import type {
  BookingGapPolicy,
  BookingSpecialDate,
  DayTimeRange,
  HolidayMode,
  HolidayOverrideRule,
  WeeklyWorkingHours,
} from '@/types/booking';
import { getIsraeliHoliday, type IsraeliHolidayInfo } from '@/utils/israeliHolidays';

export interface OccupiedSlot {
  date: string;      // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  kind?: 'appointment' | 'blocked';
  staffId?: string;
}

export interface HolidayCatalogItem {
  name: string;
  icon: string;
  defaultMode: 'closed' | 'custom' | 'regular';
  defaultStart?: string;
  defaultEnd?: string;
}

/** Master catalog of Israeli holidays for per-holiday granular user configuration */
export const ISRAELI_HOLIDAY_CATALOG: HolidayCatalogItem[] = [
  { name: 'ראש השנה', icon: '🍎', defaultMode: 'closed' },
  { name: 'ראש השנה ב׳', icon: '🍎', defaultMode: 'closed' },
  { name: 'ערב כיפור', icon: '🕯️', defaultMode: 'custom', defaultStart: '09:00', defaultEnd: '13:00' },
  { name: 'יום כיפור', icon: '🕯️', defaultMode: 'closed' },
  { name: 'סוכות', icon: '🌿', defaultMode: 'closed' },
  { name: 'שמחת תורה', icon: '📜', defaultMode: 'closed' },
  { name: 'חנוכה', icon: '🕎', defaultMode: 'regular' },
  { name: 'פורים', icon: '🎭', defaultMode: 'regular' },
  { name: 'ערב פסח', icon: '🍷', defaultMode: 'custom', defaultStart: '09:00', defaultEnd: '13:00' },
  { name: 'פסח', icon: '🍷', defaultMode: 'closed' },
  { name: 'שביעי פסח', icon: '🍷', defaultMode: 'closed' },
  { name: 'יום הזיכרון', icon: '🕯️', defaultMode: 'custom', defaultStart: '09:00', defaultEnd: '14:00' },
  { name: 'יום העצמאות', icon: '🇮🇱', defaultMode: 'closed' },
  { name: 'שבועות', icon: '🌾', defaultMode: 'closed' },
];

/** Major Israeli Shabbaton / public holidays where most businesses are closed by default */
const MAJOR_CLOSED_HOLIDAY_NAMES = new Set(
  ISRAELI_HOLIDAY_CATALOG.filter((h) => h.defaultMode === 'closed').map((h) => h.name)
);

/** Compact Apple time picker options (06:00 – 23:30 in 15-min steps) */
export const TIME_PICKER_OPTIONS: string[] = (() => {
  const opts: string[] = [];
  for (let h = 6; h <= 23; h++) {
    for (const m of [0, 15, 30, 45]) {
      if (h === 23 && m > 30) continue;
      opts.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  return opts;
})();

export function timeToMinutes(hhmm: string): number {
  const [h, m] = String(hhmm || '00:00').split(':').map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function normalizeSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

export function normalizePhone(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '');
}

/**
 * Strict Israeli phone validator (Single Source of Truth — client & server).
 * Accepts 05X-XXXXXXX (10 digits), +972-5X..., 0[23489]-XXXXXXX (9 digits), 07X-XXXXXXX (10 digits).
 * Rejects junk like "123", "0000000000", "abc".
 */
export function validateIsraeliPhone(raw: string): { valid: boolean; normalized: string; error?: string } {
  let digits = normalizePhone(raw);
  if (digits.startsWith('972') && digits.length >= 11 && digits.length <= 12) {
    digits = `0${digits.slice(3)}`;
  }
  if (!digits) {
    return { valid: false, normalized: '', error: 'נא להזין מספר טלפון תקין.' };
  }
  // Reject repeated single-digit junk (e.g. 0500000000, 0555555555)
  if (/^05(\d)\1{7}$/.test(digits) || /^(\d)\1+$/.test(digits)) {
    return { valid: false, normalized: digits, error: 'מספר הטלפון שהוזן אינו תקין — נא להזין מספר אמיתי.' };
  }
  const isMobile = /^05\d{8}$/.test(digits);
  const isLandline = /^0[23489]\d{7}$/.test(digits);
  const isVoip = /^07\d{8}$/.test(digits);
  if (!isMobile && !isLandline && !isVoip) {
    return {
      valid: false,
      normalized: digits,
      error: 'נא להזין מספר טלפון ישראלי תקין (למשל 050-1234567 — 10 ספרות).',
    };
  }
  return { valid: true, normalized: digits };
}

export function formatDurationHebrew(minutes: number): string {
  const mins = Math.max(0, Math.round(minutes));
  if (mins < 60) return `${mins} דק׳`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) return h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שע׳`;
  if (rem === 30) return h === 1 ? 'שעה וחצי' : `${h}.5 שע׳`;
  return `${h} שע׳ ו-${rem} דק׳`;
}

export function buildWazeUrl(address: string): string {
  const clean = String(address || '').trim();
  if (!clean) return '';
  return `https://waze.com/ul?q=${encodeURIComponent(clean)}&navigate=yes`;
}

export function buildWhatsAppUrl(phone: string, text?: string): string {
  let digits = normalizePhone(phone);
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length >= 9) {
    digits = `972${digits.slice(1)}`;
  }
  const base = `https://wa.me/${digits}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const HEB_DAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const HEB_DAYS_FULL = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const HEB_MONTHS_FULL = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];

export function formatHebrewMonthYear(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1]) return '';
  return `${HEB_MONTHS_FULL[parts[1] - 1] || ''} ${parts[0]}`;
}

export function getDayLabelShort(dayIndex: number): string {
  return HEB_DAYS_SHORT[dayIndex] || '';
}

export function getNextDays(count = 14, startIso?: string): Array<{
  iso: string;
  dayOfWeek: number;
  dayShort: string;
  dayFull: string;
  dayNum: number;
  monthNum: number;
  year: number;
  isToday: boolean;
  holiday: IsraeliHolidayInfo | null;
}> {
  const result = [];
  const todayIso = toLocalIsoDate(new Date());
  const base = startIso && /^\d{4}-\d{2}-\d{2}$/.test(startIso)
    ? new Date(Number(startIso.slice(0, 4)), Number(startIso.slice(5, 7)) - 1, Number(startIso.slice(8, 10)), 12, 0, 0, 0)
    : new Date();
  base.setHours(12, 0, 0, 0);
  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const dow = d.getDay();
    const iso = toLocalIsoDate(d);
    result.push({
      iso,
      dayOfWeek: dow,
      dayShort: HEB_DAYS_SHORT[dow],
      dayFull: HEB_DAYS_FULL[dow],
      dayNum: d.getDate(),
      monthNum: d.getMonth() + 1,
      year: d.getFullYear(),
      isToday: iso === todayIso,
      holiday: getIsraeliHoliday(iso),
    });
  }
  return result;
}

export function formatHebrewDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const dayName = HEB_DAYS_FULL[d.getDay()] || '';
  return `יום ${dayName}, ${String(parts[2]).padStart(2, '0')}/${String(parts[1]).padStart(2, '0')}`;
}

/**
 * Resolves the effective working shifts & breaks for a specific date (Single Source of Truth):
 * Priority 1: Special Date override (vacation / blocked date / custom hours)
 * Priority 2: Per-Holiday granular override (`holidayRules[holiday.name]`)
 * Priority 3: Global Israeli Holidays mode (`close_major` vs `open_all`)
 * Priority 4: Weekly working hours + unlimited breaks (and legacy shifts)
 */
export function resolveDaySchedule(params: {
  dateIso: string;
  workingHours: WeeklyWorkingHours;
  holidayMode?: HolidayMode;
  holidayRules?: Record<string, HolidayOverrideRule>;
  holidayEveHours?: DayTimeRange;
  specialDates?: BookingSpecialDate[];
}): {
  enabled: boolean;
  shifts: DayTimeRange[];
  breaks: DayTimeRange[];
  reason?: string;
  holiday?: IsraeliHolidayInfo | null;
} {
  const {
    dateIso,
    workingHours,
    holidayMode = 'close_major',
    holidayRules = {},
    holidayEveHours,
    specialDates = [],
  } = params;
  const holiday = getIsraeliHoliday(dateIso);

  // 1. Special Date / Vacation Override (highest priority)
  const matchingSpecial = specialDates.find((sd) => {
    if (!sd?.date) return false;
    const end = sd.endDate && sd.endDate >= sd.date ? sd.endDate : sd.date;
    return dateIso >= sd.date && dateIso <= end;
  });

  if (matchingSpecial) {
    if (matchingSpecial.closed) {
      return { enabled: false, shifts: [], breaks: [], reason: matchingSpecial.label || 'סגור בתאריך זה', holiday };
    }
    return {
      enabled: true,
      shifts: [{ start: matchingSpecial.start || '09:00', end: matchingSpecial.end || '14:00' }],
      breaks: [],
      reason: matchingSpecial.label || 'שעות מיוחדות',
      holiday,
    };
  }

  // 2. Per-Holiday Granular Rule (exact control per holiday!)
  if (holiday && holidayRules[holiday.name]) {
    const rule = holidayRules[holiday.name];
    if (rule.mode === 'closed') {
      return { enabled: false, shifts: [], breaks: [], reason: `${holiday.icon} ${holiday.name}`, holiday };
    }
    if (rule.mode === 'custom') {
      return {
        enabled: true,
        shifts: [{ start: rule.start || '09:00', end: rule.end || '13:30' }],
        breaks: [],
        reason: `${holiday.icon} ${holiday.name} (${rule.start || '09:00'}–${rule.end || '13:30'})`,
        holiday,
      };
    }
    // rule.mode === 'regular' falls through to weekly schedule
  } else if (holiday && holidayMode !== 'open_all') {
    // 3. Global Israeli Holiday Auto-Handling
    if (MAJOR_CLOSED_HOLIDAY_NAMES.has(holiday.name)) {
      return { enabled: false, shifts: [], breaks: [], reason: `${holiday.icon} ${holiday.name}`, holiday };
    }
    if (holiday.name.startsWith('ערב ')) {
      const eveStart = holidayEveHours?.start || '09:00';
      const eveEnd = holidayEveHours?.end || '13:30';
      return {
        enabled: true,
        shifts: [{ start: eveStart, end: eveEnd }],
        breaks: [],
        reason: `${holiday.icon} ${holiday.name} (${eveStart}–${eveEnd})`,
        holiday,
      };
    }
  }

  // 4. Weekly schedule (supports unlimited breaks + legacy shifts)
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3) return { enabled: false, shifts: [], breaks: [], holiday };
  const targetDate = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  const dayConfig = workingHours?.[String(targetDate.getDay())];
  if (!dayConfig || !dayConfig.enabled) {
    return { enabled: false, shifts: [], breaks: [], holiday };
  }

  const shifts: DayTimeRange[] =
    Array.isArray(dayConfig.shifts) && dayConfig.shifts.length > 0
      ? dayConfig.shifts
      : [{ start: dayConfig.start || '09:00', end: dayConfig.end || '18:00' }];

  const breaks: DayTimeRange[] = Array.isArray(dayConfig.breaks) ? dayConfig.breaks : [];

  return { enabled: true, shifts, breaks, holiday };
}

export interface TimelineSegment {
  id: string;
  kind: 'appointment' | 'blocked' | 'break' | 'free';
  startTime: string;
  endTime: string;
  durationMinutes: number;
  label?: string;
  appointmentId?: string;
  /** True when a free gap is shorter than the shortest active service in the business */
  isDeadGap?: boolean;
}

/**
 * Builds an exact, distortion-free chronological Day Timeline for ANY mix of service durations (15/30/45/60/90/120 min).
 * Automatically flags unbookable dead gaps (`durationMinutes < minServiceDuration`) so the owner sees them clearly.
 */
export function buildDayTimeline(params: {
  dateIso: string;
  workingHours: WeeklyWorkingHours;
  holidayMode?: HolidayMode;
  holidayRules?: Record<string, HolidayOverrideRule>;
  holidayEveHours?: DayTimeRange;
  specialDates?: BookingSpecialDate[];
  minServiceDuration?: number;
  appointments: Array<{
    id: string;
    date: string;
    startTime: string;
    endTime: string;
    status: string;
    clientName?: string;
    serviceName?: string;
  }>;
}): { enabled: boolean; reason?: string; segments: TimelineSegment[] } {
  const {
    dateIso,
    workingHours,
    holidayMode,
    holidayRules,
    holidayEveHours,
    specialDates,
    minServiceDuration = 0,
    appointments,
  } = params;
  const resolved = resolveDaySchedule({
    dateIso,
    workingHours,
    holidayMode,
    holidayRules,
    holidayEveHours,
    specialDates,
  });

  const dayAppts = (appointments || []).filter((a) => a.date === dateIso && a.status !== 'cancelled');
  if (!resolved.enabled && dayAppts.length === 0) {
    return { enabled: false, reason: resolved.reason, segments: [] };
  }

  // Collect all busy blocks (appointments + manual blocks + recurring breaks)
  const busy: Array<{
    id: string;
    kind: 'appointment' | 'blocked' | 'break';
    start: number;
    end: number;
    label?: string;
    appointmentId?: string;
  }> = [];

  for (const a of dayAppts) {
    const s = timeToMinutes(a.startTime);
    const e = Math.max(s + 15, timeToMinutes(a.endTime));
    busy.push({
      id: a.id,
      kind: a.status === 'blocked' ? 'blocked' : 'appointment',
      start: s,
      end: e,
      label: a.status === 'blocked' ? a.serviceName || 'זמן חסום' : a.clientName || 'פגישה',
      appointmentId: a.id,
    });
  }

  resolved.breaks.forEach((br, idx) => {
    const s = timeToMinutes(br.start);
    const e = timeToMinutes(br.end);
    if (e > s) {
      // Only add recurring break if not already covered by an explicit appointment/block
      const overlapped = busy.some((b) => s < b.end && e > b.start);
      if (!overlapped) {
        busy.push({ id: `break_${idx}_${br.start}`, kind: 'break', start: s, end: e, label: '☕ הפסקה' });
      }
    }
  });

  busy.sort((a, b) => a.start - b.start || a.end - b.end);

  const shifts = resolved.shifts.length > 0 ? resolved.shifts : [];
  const segments: TimelineSegment[] = [];

  if (shifts.length === 0) {
    // Closed day that still has manually placed appointments
    busy.forEach((b) => {
      segments.push({
        id: b.id,
        kind: b.kind,
        startTime: minutesToTime(b.start),
        endTime: minutesToTime(b.end),
        durationMinutes: b.end - b.start,
        label: b.label,
        appointmentId: b.appointmentId,
      });
    });
    return { enabled: true, reason: resolved.reason, segments };
  }

  for (const shift of shifts) {
    let cursor = timeToMinutes(shift.start);
    const shiftEnd = timeToMinutes(shift.end);
    const shiftBusy = busy.filter((b) => b.end > cursor && b.start < shiftEnd);

    for (const b of shiftBusy) {
      if (b.start > cursor) {
        const gapDur = b.start - cursor;
        segments.push({
          id: `free_${cursor}_${b.start}`,
          kind: 'free',
          startTime: minutesToTime(cursor),
          endTime: minutesToTime(b.start),
          durationMinutes: gapDur,
          isDeadGap: minServiceDuration > 0 && gapDur < minServiceDuration,
        });
      }
      segments.push({
        id: b.id,
        kind: b.kind,
        startTime: minutesToTime(b.start),
        endTime: minutesToTime(b.end),
        durationMinutes: b.end - b.start,
        label: b.label,
        appointmentId: b.appointmentId,
      });
      cursor = Math.max(cursor, b.end);
    }

    if (cursor < shiftEnd) {
      const gapDur = shiftEnd - cursor;
      segments.push({
        id: `free_${cursor}_${shiftEnd}`,
        kind: 'free',
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(shiftEnd),
        durationMinutes: gapDur,
        isDeadGap: minServiceDuration > 0 && gapDur < minServiceDuration,
      });
    }
  }

  return { enabled: true, reason: resolved.reason, segments };
}

/**
 * Customer-facing Smart Gap-Free Slot Generator (Apple / Square / Fresha algorithm):
 * Scans real free intervals `[gapStart, gapEnd]` inside working shifts and prevents dead unbookable gaps:
 * - `'smart_gap_free'` (default): allows start `t` ONLY if leading gap is `0` or `>= minServiceDuration + buffer`
 *   AND trailing gap is `0` or `>= minServiceDuration`. Marks adjacent slots (`leadGap === 0 || trailGap === 0`) as `recommended`.
 * - `'tight_cluster'` (Tetris mode): when the day already has ≥1 booking, offers ONLY slots adjacent to existing bookings
 *   (or shift boundaries) so the day packs tightly with zero gaps.
 * - `'flexible'`: allows every non-overlapping start time in clean 15/30-min steps.
 */
export function buildCustomerDaySchedule(params: {
  dateIso: string;
  workingHours: WeeklyWorkingHours;
  holidayMode?: HolidayMode;
  holidayRules?: Record<string, HolidayOverrideRule>;
  holidayEveHours?: DayTimeRange;
  specialDates?: BookingSpecialDate[];
  durationMinutes: number;
  bufferMinutes: number;
  occupiedSlots: OccupiedSlot[];
  gapPolicy?: BookingGapPolicy;
  minServiceDuration?: number;
  nowDate?: Date;
}): {
  availableStarts: Array<{ startTime: string; endTime: string; recommended?: boolean }>;
  occupiedBlocks: Array<{ startTime: string; endTime: string }>;
} {
  const {
    dateIso,
    workingHours,
    holidayMode,
    holidayRules,
    holidayEveHours,
    specialDates,
    durationMinutes,
    bufferMinutes,
    occupiedSlots,
    gapPolicy = 'smart_gap_free',
  } = params;

  const resolved = resolveDaySchedule({
    dateIso,
    workingHours,
    holidayMode,
    holidayRules,
    holidayEveHours,
    specialDates,
  });
  if (!resolved.enabled || resolved.shifts.length === 0) {
    return { availableStarts: [], occupiedBlocks: [] };
  }

  const dur = Math.max(15, Number(durationMinutes) || 30);
  const buf = Math.max(0, Number(bufferMinutes) || 0);
  const minDur = Math.max(15, Number(params.minServiceDuration) || dur);
  // Apple / Booksy clean stepping:
  // In smart_gap_free / tight_cluster: step by service duration + buffer (zero 15-min button spam!).
  // In flexible mode: clean 30-min steps (never noisy 15-min spam unless service is 15 min).
  const step = gapPolicy === 'flexible' ? (dur < 30 ? 15 : 30) : dur + buf;

  const now = params.nowDate || new Date();
  const isToday = toLocalIsoDate(now) === dateIso;
  const minAllowedToday = isToday ? now.getHours() * 60 + now.getMinutes() + 15 : -1;

  const dayOccupied = (occupiedSlots || [])
    .filter((o) => o.date === dateIso)
    .map((o) => ({
      start: timeToMinutes(o.startTime),
      end: timeToMinutes(o.endTime),
      startTime: o.startTime,
      endTime: o.endTime,
      kind: o.kind || 'appointment',
    }))
    .sort((a, b) => a.start - b.start);

  const hasExistingBookings = dayOccupied.some((o) => o.kind !== 'blocked');

  // Build merged busy intervals (bookings + buffer, plus recurring breaks)
  const busyIntervals = [
    ...dayOccupied.map((o) => ({ start: o.start, end: o.end + buf })),
    ...resolved.breaks.map((br) => ({ start: timeToMinutes(br.start), end: timeToMinutes(br.end) })),
  ].sort((a, b) => a.start - b.start || a.end - b.end);

  const availableStarts: Array<{ startTime: string; endTime: string; recommended?: boolean }> = [];
  const seen = new Set<string>();

  for (const shift of resolved.shifts) {
    const sStart = timeToMinutes(shift.start);
    const sEnd = timeToMinutes(shift.end);

    // Extract exact free intervals inside this shift
    const freeGaps: Array<{ start: number; end: number }> = [];
    let cursor = sStart;
    for (const b of busyIntervals) {
      if (b.end <= cursor) continue;
      if (b.start >= sEnd) break;
      if (b.start > cursor) {
        freeGaps.push({ start: cursor, end: Math.min(b.start, sEnd) });
      }
      cursor = Math.max(cursor, b.end);
    }
    if (cursor < sEnd) {
      freeGaps.push({ start: cursor, end: sEnd });
    }

    for (const gap of freeGaps) {
      if (gap.end - gap.start < dur) continue;

      // Build candidate start times inside this free gap:
      // Always include exact `gap.start` (adjacent to previous booking) and `gap.end - dur` (adjacent to next booking/close),
      // plus clean step-aligned times in between.
      const candidateSet = new Set<number>();
      candidateSet.add(gap.start);
      candidateSet.add(gap.end - dur);
      for (let t = gap.start; t + dur <= gap.end; t += step) {
        candidateSet.add(t);
      }
      const candidates = Array.from(candidateSet).sort((a, b) => a - b);
      const gapLen = gap.end - gap.start;
      // Mathematical edge-case guard:
      // If a valid free gap can hold `dur` (e.g. 90 min inside 16:00–18:00 = 120 min)
      // but CANNOT mathematically fit `dur + minDur` (90 + 45 = 135 > 120),
      // NEVER throw away the entire 2-hour window! Allow packing at `gap.start` (16:00) and `gap.end - dur` (16:30).
      const cannotFitSecondService = gapLen < dur + minDur;

      let addedInGap = 0;

      for (const t of candidates) {
        if (isToday && t < minAllowedToday) continue;
        const candEnd = t + dur;
        if (candEnd > gap.end) continue;

        const leadGap = t - gap.start;
        const trailGap = gap.end - (candEnd + buf);
        const touchesBoundary = leadGap === 0 || gap.end - candEnd === 0;

        if (gapPolicy === 'tight_cluster' && hasExistingBookings) {
          // Tetris mode: only adjacent to an existing booking/break/shift edge
          if (!touchesBoundary) continue;
        } else if (gapPolicy === 'smart_gap_free' || (gapPolicy === 'tight_cluster' && !hasExistingBookings)) {
          if (cannotFitSecondService) {
            // Only offer clean edge-packed starts (`gap.start` or `gap.end - dur`)
            if (!touchesBoundary) continue;
          } else {
            // Smart Gap-Free: forbid creating a dead leading or trailing gap shorter than the shortest service!
            const leadOk = leadGap === 0 || leadGap >= minDur + buf;
            const trailOk = gap.end - candEnd === 0 || trailGap >= minDur;
            if (!leadOk || !trailOk) continue;
          }
        }

        const st = minutesToTime(t);
        if (!seen.has(st)) {
          seen.add(st);
          addedInGap++;
          availableStarts.push({
            startTime: st,
            endTime: minutesToTime(candEnd),
            recommended: touchesBoundary && hasExistingBookings,
          });
        }
      }

      // Safety fallback: if a valid free gap had zero surviving slots (e.g. due to buffer rounding),
      // always offer `gap.start` so real bookable time is NEVER silently dropped!
      if (addedInGap === 0) {
        const fallbackT = gap.start;
        if (!isToday || fallbackT >= minAllowedToday) {
          const st = minutesToTime(fallbackT);
          if (!seen.has(st)) {
            seen.add(st);
            availableStarts.push({
              startTime: st,
              endTime: minutesToTime(fallbackT + dur),
              recommended: hasExistingBookings,
            });
          }
        }
      }
    }
  }

  availableStarts.sort((a, b) => a.startTime.localeCompare(b.startTime));

  // ONLY expose real client appointments for swap/waitlist inquiries — NEVER owner's lunch breaks or personal blocks!
  const occupiedBlocks = dayOccupied
    .filter((o) => o.kind !== 'blocked' && (!isToday || o.end > minAllowedToday))
    .map((o) => ({ startTime: o.startTime, endTime: o.endTime }));

  return { availableStarts, occupiedBlocks };
}

/**
 * Checks whether a provider's manually selected time creates a dead unbookable gap
 * (< shortest active service) before or after the booking. Non-blocking warning for the owner.
 */
export function checkDeadGapWarning(params: {
  dateIso: string;
  startTime: string;
  durationMinutes: number;
  minServiceDuration: number;
  bufferMinutes: number;
  workingHours: WeeklyWorkingHours;
  holidayMode?: HolidayMode;
  holidayRules?: Record<string, HolidayOverrideRule>;
  holidayEveHours?: DayTimeRange;
  specialDates?: BookingSpecialDate[];
  occupiedSlots: OccupiedSlot[];
}): { createsDeadGap: boolean; deadGapMinutes: number; message?: string } {
  const {
    dateIso,
    startTime,
    durationMinutes,
    minServiceDuration,
    bufferMinutes,
    workingHours,
    holidayMode,
    holidayRules,
    holidayEveHours,
    specialDates,
    occupiedSlots,
  } = params;

  if (!startTime || minServiceDuration <= 15) return { createsDeadGap: false, deadGapMinutes: 0 };

  const resolved = resolveDaySchedule({
    dateIso,
    workingHours,
    holidayMode,
    holidayRules,
    holidayEveHours,
    specialDates,
  });
  if (!resolved.enabled || resolved.shifts.length === 0) return { createsDeadGap: false, deadGapMinutes: 0 };

  const t = timeToMinutes(startTime);
  const candEnd = t + Math.max(15, durationMinutes);
  const buf = Math.max(0, bufferMinutes || 0);

  const shift = resolved.shifts.find((s) => t >= timeToMinutes(s.start) && candEnd <= timeToMinutes(s.end));
  if (!shift) return { createsDeadGap: false, deadGapMinutes: 0 };

  const sStart = timeToMinutes(shift.start);
  const sEnd = timeToMinutes(shift.end);

  const busy = [
    ...(occupiedSlots || [])
      .filter((o) => o.date === dateIso)
      .map((o) => ({ start: timeToMinutes(o.startTime), end: timeToMinutes(o.endTime) + buf })),
    ...resolved.breaks.map((br) => ({ start: timeToMinutes(br.start), end: timeToMinutes(br.end) })),
  ];

  // Nearest boundary before t
  let prevEnd = sStart;
  for (const b of busy) {
    if (b.end <= t && b.end > prevEnd) prevEnd = b.end;
  }
  // Nearest boundary after candEnd
  let nextStart = sEnd;
  for (const b of busy) {
    if (b.start >= candEnd && b.start < nextStart) nextStart = b.start;
  }

  const leadGap = t - prevEnd;
  const trailGap = nextStart - (candEnd + buf);

  if (leadGap > 0 && leadGap < minServiceDuration) {
    return {
      createsDeadGap: true,
      deadGapMinutes: leadGap,
      message: `שים לב: תיווצר הפסקה מתה של ${formatDurationHebrew(leadGap)} לפני התור (קצר מהשירות הקצר ביותר שלך — ${formatDurationHebrew(minServiceDuration)}).`,
    };
  }
  if (trailGap > 0 && trailGap < minServiceDuration) {
    return {
      createsDeadGap: true,
      deadGapMinutes: trailGap,
      message: `שים לב: תיווצר הפסקה מתה של ${formatDurationHebrew(trailGap)} אחרי התור (קצר מהשירות הקצר ביותר שלך — ${formatDurationHebrew(minServiceDuration)}).`,
    };
  }

  return { createsDeadGap: false, deadGapMinutes: 0 };
}

/**
 * Pure slot generator (DRY Single Source of Truth used by both client UI & server double-booking check).
 */
export function generateAvailableSlots(params: {
  dateIso: string;
  workingHours: WeeklyWorkingHours;
  holidayMode?: HolidayMode;
  holidayRules?: Record<string, HolidayOverrideRule>;
  holidayEveHours?: DayTimeRange;
  specialDates?: BookingSpecialDate[];
  durationMinutes: number;
  bufferMinutes: number;
  occupiedSlots: OccupiedSlot[];
  gapPolicy?: BookingGapPolicy;
  minServiceDuration?: number;
  nowDate?: Date;
}): string[] {
  return buildCustomerDaySchedule(params).availableStarts.map((s) => s.startTime);
}


/**
 * DRY Single Source of Truth (Rules 2 & 4):
 * True ONLY if the appointment is still active (not cancelled/completed) AND its actual
 * local END time (`date` + `endTime`, e.g. `2026-12-13 16:00`) has NOT passed yet!
 * Prevents finished same-day appointments (e.g. 15:00-16:00 when it is 16:24) from showing as "upcoming".
 */
export function isAppointmentUpcoming(
  date: string,
  endTime?: string,
  startTime?: string,
  status?: string,
  now: Date = new Date()
): boolean {
  if (status === 'cancelled' || status === 'completed') return false;
  if (!date) return false;
  const todayIso = toLocalIsoDate(now);
  if (date > todayIso) return true;
  if (date < todayIso) return false;
  const refTime = (endTime || startTime || '23:59').slice(0, 5);
  const [hStr, mStr] = refTime.split(':');
  const endMins = (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  return endMins > nowMins;
}
