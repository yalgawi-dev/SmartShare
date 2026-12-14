import type { BookingAppointment, BookingBusinessProfile } from '@/types/booking';
import { minutesToTime, resolveDaySchedule, timeToMinutes } from '@/utils/bookingSlots';

export type DayOptimizeStrategy = 'pack_start' | 'pack_end';

export interface ProposedDayMove {
  appointment: BookingAppointment;
  oldStart: string;
  oldEnd: string;
  newStart: string;
  newEnd: string;
  shiftMinutes: number; // negative = earlier, positive = later
}

export interface DayOptimizationPlan {
  strategy: DayOptimizeStrategy;
  totalAppointments: number;
  currentDeadGapMinutes: number;
  optimizedDeadGapMinutes: number;
  savedGapMinutes: number;
  proposedMoves: ProposedDayMove[];
  unmovedPinnedIds: string[];
}

interface TimeBlock {
  start: number;
  end: number;
}

function overlaps(a: TimeBlock, b: TimeBlock): boolean {
  return a.start < b.end && a.end > b.start;
}

function computeDeadGapBetweenAppointments(blocks: TimeBlock[], bufferMinutes: number): number {
  if (blocks.length < 2) return 0;
  const sorted = [...blocks].sort((a, b) => a.start - b.start);
  let dead = 0;
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i].start - sorted[i - 1].end - bufferMinutes;
    if (gap > 0) dead += gap;
  }
  return dead;
}

/**
 * Pure, deterministic Smart Day Optimizer (Rule 13 — decoupled algorithm).
 * Respects:
 * - Official working hours, breaks, holidays & special dates (`resolveDaySchedule`)
 * - Manual blocked slots (`status === 'blocked'`)
 * - User-locked constraints (`pinnedIds` — clients who cannot move)
 * - Service duration + `bufferMinutes` between appointments
 */
export function buildDayOptimizationPlan(params: {
  dateIso: string;
  profile: BookingBusinessProfile;
  dayAppointments: BookingAppointment[];
  strategy: DayOptimizeStrategy;
  pinnedIds?: string[];
}): DayOptimizationPlan {
  const { dateIso, profile, dayAppointments, strategy, pinnedIds = [] } = params;
  const pinnedSet = new Set(pinnedIds);
  const buffer = Math.max(0, Number(profile.bufferMinutes || 0));

  const activeAppts = dayAppointments
    .filter((a) => a.date === dateIso && (a.status === 'confirmed' || a.status === 'pending'))
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  if (activeAppts.length < 2) {
    return {
      strategy,
      totalAppointments: activeAppts.length,
      currentDeadGapMinutes: 0,
      optimizedDeadGapMinutes: 0,
      savedGapMinutes: 0,
      proposedMoves: [],
      unmovedPinnedIds: pinnedIds,
    };
  }

  const currentBlocks = activeAppts.map((a) => ({
    start: timeToMinutes(a.startTime),
    end: timeToMinutes(a.endTime),
  }));
  const currentDeadGapMinutes = computeDeadGapBetweenAppointments(currentBlocks, buffer);

  const schedule = resolveDaySchedule({
    dateIso,
    workingHours: profile.workingHours,
    holidayMode: profile.holidayMode,
    holidayRules: profile.holidayRules,
    holidayEveHours: profile.holidayEveHours,
    specialDates: profile.specialDates,
  });

  const hasShifts = schedule.enabled && Array.isArray(schedule.shifts) && schedule.shifts.length > 0;
  const sortedShifts = hasShifts
    ? [...schedule.shifts].sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start))
    : [];
  const dayStart = hasShifts
    ? timeToMinutes(sortedShifts[0].start)
    : Math.min(...currentBlocks.map((b) => b.start));
  const dayEnd = hasShifts
    ? timeToMinutes(sortedShifts[sortedShifts.length - 1].end)
    : Math.max(...currentBlocks.map((b) => b.end));

  // Hard obstacles that NEVER move: manual blocks + scheduled breaks + gaps between split shifts + pinned appointments
  const obstacles: TimeBlock[] = [];
  for (let i = 1; i < sortedShifts.length; i++) {
    const gapStart = timeToMinutes(sortedShifts[i - 1].end);
    const gapEnd = timeToMinutes(sortedShifts[i].start);
    if (gapEnd > gapStart) obstacles.push({ start: gapStart, end: gapEnd });
  }
  for (const a of dayAppointments) {
    if (a.date === dateIso && a.status === 'blocked') {
      obstacles.push({ start: timeToMinutes(a.startTime), end: timeToMinutes(a.endTime) });
    }
  }
  if (schedule.enabled && Array.isArray(schedule.breaks)) {
    for (const br of schedule.breaks) {
      obstacles.push({ start: timeToMinutes(br.start), end: timeToMinutes(br.end) });
    }
  }

  const pinnedAppts = activeAppts.filter((a) => pinnedSet.has(a.id));
  const movableAppts = activeAppts.filter((a) => !pinnedSet.has(a.id));
  for (const p of pinnedAppts) {
    obstacles.push({ start: timeToMinutes(p.startTime), end: timeToMinutes(p.endTime) });
  }

  const occupied: TimeBlock[] = [...obstacles];
  const finalBlocks: TimeBlock[] = pinnedAppts.map((p) => ({
    start: timeToMinutes(p.startTime),
    end: timeToMinutes(p.endTime),
  }));
  const proposedMoves: ProposedDayMove[] = [];

  const orderedMovable =
    strategy === 'pack_end' ? [...movableAppts].reverse() : [...movableAppts];

  for (const appt of orderedMovable) {
    const oldStartMin = timeToMinutes(appt.startTime);
    const oldEndMin = timeToMinutes(appt.endTime);
    const dur = Math.max(15, oldEndMin - oldStartMin);

    let chosenStart = oldStartMin;

    if (strategy === 'pack_start') {
      let cursor = dayStart;
      while (cursor + dur <= dayEnd) {
        const candidate: TimeBlock = { start: cursor, end: cursor + dur };
        const conflict = occupied.find((ob) =>
          overlaps({ start: candidate.start - buffer, end: candidate.end + buffer }, ob)
        );
        if (!conflict) {
          chosenStart = cursor;
          break;
        }
        cursor = Math.max(cursor + 5, conflict.end + buffer);
      }
    } else {
      let cursor = dayEnd - dur;
      while (cursor >= dayStart) {
        const candidate: TimeBlock = { start: cursor, end: cursor + dur };
        const conflict = occupied.find((ob) =>
          overlaps({ start: candidate.start - buffer, end: candidate.end + buffer }, ob)
        );
        if (!conflict) {
          chosenStart = cursor;
          break;
        }
        cursor = Math.min(cursor - 5, conflict.start - buffer - dur);
      }
    }

    const chosenEnd = chosenStart + dur;
    occupied.push({ start: chosenStart, end: chosenEnd });
    finalBlocks.push({ start: chosenStart, end: chosenEnd });

    if (chosenStart !== oldStartMin) {
      proposedMoves.push({
        appointment: appt,
        oldStart: appt.startTime,
        oldEnd: appt.endTime,
        newStart: minutesToTime(chosenStart),
        newEnd: minutesToTime(chosenEnd),
        shiftMinutes: chosenStart - oldStartMin,
      });
    }
  }

  proposedMoves.sort((a, b) => timeToMinutes(a.oldStart) - timeToMinutes(b.oldStart));
  const optimizedDeadGapMinutes = computeDeadGapBetweenAppointments(finalBlocks, buffer);
  const savedGapMinutes = Math.max(0, currentDeadGapMinutes - optimizedDeadGapMinutes);

  return {
    strategy,
    totalAppointments: activeAppts.length,
    currentDeadGapMinutes,
    optimizedDeadGapMinutes,
    savedGapMinutes,
    proposedMoves,
    unmovedPinnedIds: pinnedIds,
  };
}
