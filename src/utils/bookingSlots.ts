import type {
  BookingSpecialDate,
  DayTimeRange,
  HolidayMode,
  WeeklyWorkingHours,
} from '@/types/booking';
import { getIsraeliHoliday, type IsraeliHolidayInfo } from '@/utils/israeliHolidays';

export interface OccupiedSlot {
  date: string;      // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
}

/** Major Israeli Shabbaton / public holidays where most businesses are closed */
const MAJOR_CLOSED_HOLIDAY_NAMES = new Set([
  'ראש השנה',
  'ראש השנה ב׳',
  'יום כיפור',
  'סוכות',
  'שמחת תורה',
  'פסח',
  'שביעי פסח',
  'יום העצמאות',
  'שבועות',
]);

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

export function getDayLabelShort(dayIndex: number): string {
  return HEB_DAYS_SHORT[dayIndex] || '';
}

export function getNextDays(count = 14): Array<{
  iso: string;
  dayOfWeek: number;
  dayShort: string;
  dayFull: string;
  dayNum: number;
  monthNum: number;
  isToday: boolean;
  holiday: IsraeliHolidayInfo | null;
}> {
  const result = [];
  const base = new Date();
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
      isToday: i === 0,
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
 * Resolves the effective working shifts for a specific date (Single Source of Truth):
 * Priority 1: Special Date override (vacation / blocked date / custom hours)
 * Priority 2: Israeli Holidays rule (`close_major` auto-closes Shabbaton holidays & shortens Holiday Eves)
 * Priority 3: Weekly working hours (supports split shifts / lunch breaks!)
 */
export function resolveDaySchedule(params: {
  dateIso: string;
  workingHours: WeeklyWorkingHours;
  holidayMode?: HolidayMode;
  specialDates?: BookingSpecialDate[];
}): {
  enabled: boolean;
  shifts: DayTimeRange[];
  reason?: string;
  holiday?: IsraeliHolidayInfo | null;
} {
  const { dateIso, workingHours, holidayMode = 'close_major', specialDates = [] } = params;
  const holiday = getIsraeliHoliday(dateIso);

  // 1. Special Date / Vacation Override (highest priority)
  const matchingSpecial = specialDates.find((sd) => {
    if (!sd?.date) return false;
    const end = sd.endDate && sd.endDate >= sd.date ? sd.endDate : sd.date;
    return dateIso >= sd.date && dateIso <= end;
  });

  if (matchingSpecial) {
    if (matchingSpecial.closed) {
      return { enabled: false, shifts: [], reason: matchingSpecial.label || 'סגור בתאריך זה', holiday };
    }
    return {
      enabled: true,
      shifts: [{ start: matchingSpecial.start || '09:00', end: matchingSpecial.end || '14:00' }],
      reason: matchingSpecial.label || 'שעות מיוחדות',
      holiday,
    };
  }

  // 2. Israeli Holiday Auto-Handling
  if (holiday && holidayMode !== 'open_all') {
    if (MAJOR_CLOSED_HOLIDAY_NAMES.has(holiday.name)) {
      return { enabled: false, shifts: [], reason: `${holiday.icon} ${holiday.name}`, holiday };
    }
    if (holiday.name.startsWith('ערב ')) {
      return {
        enabled: true,
        shifts: [{ start: '09:00', end: '13:30' }],
        reason: `${holiday.icon} ${holiday.name} (שעות מקוצרות)`,
        holiday,
      };
    }
  }

  // 3. Weekly schedule (with split shifts support)
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3) return { enabled: false, shifts: [], holiday };
  const targetDate = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  const dayConfig = workingHours?.[String(targetDate.getDay())];
  if (!dayConfig || !dayConfig.enabled) {
    return { enabled: false, shifts: [], holiday };
  }

  const shifts: DayTimeRange[] =
    Array.isArray(dayConfig.shifts) && dayConfig.shifts.length > 0
      ? dayConfig.shifts
      : [{ start: dayConfig.start || '09:00', end: dayConfig.end || '18:00' }];

  return { enabled: true, shifts, holiday };
}

/**
 * Pure slot generator (DRY Single Source of Truth used by both client UI & server double-booking check).
 */
export function generateAvailableSlots(params: {
  dateIso: string;
  workingHours: WeeklyWorkingHours;
  holidayMode?: HolidayMode;
  specialDates?: BookingSpecialDate[];
  durationMinutes: number;
  bufferMinutes: number;
  occupiedSlots: OccupiedSlot[];
  nowDate?: Date;
}): string[] {
  const { dateIso, workingHours, holidayMode, specialDates, durationMinutes, bufferMinutes, occupiedSlots } = params;
  const resolved = resolveDaySchedule({ dateIso, workingHours, holidayMode, specialDates });
  if (!resolved.enabled || resolved.shifts.length === 0) return [];

  const dur = Math.max(10, Number(durationMinutes) || 30);
  const buf = Math.max(0, Number(bufferMinutes) || 0);
  const step = Math.min(30, dur <= 15 ? 15 : dur <= 20 ? 20 : 30);

  const now = params.nowDate || new Date();
  const isToday = toLocalIsoDate(now) === dateIso;
  const minAllowedToday = isToday ? now.getHours() * 60 + now.getMinutes() + 15 : -1;

  const dayBusy = (occupiedSlots || [])
    .filter((o) => o.date === dateIso)
    .map((o) => ({
      start: timeToMinutes(o.startTime),
      end: timeToMinutes(o.endTime) + buf,
    }));

  const available = new Set<string>();
  for (const shift of resolved.shifts) {
    const startMin = timeToMinutes(shift.start);
    const endMin = timeToMinutes(shift.end);
    for (let t = startMin; t + dur <= endMin; t += step) {
      if (isToday && t < minAllowedToday) continue;
      const candidateEnd = t + dur;
      const overlaps = dayBusy.some((b) => t < b.end && candidateEnd > b.start);
      if (!overlaps) {
        available.add(minutesToTime(t));
      }
    }
  }
  return Array.from(available).sort();
}
