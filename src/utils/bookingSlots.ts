import type {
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

export interface DaySlotTile {
  time: string;    // HH:mm (start)
  endTime: string; // HH:mm (end)
  status: 'available' | 'occupied' | 'break';
}

/**
 * Generates the FULL service-aligned tile grid for a date so clients & providers see EVERY slot cleanly:
 * - Step matches service duration (`dur`) so a 60-min lesson at 15:00–16:00 appears as ONE clear block
 *   (NEVER duplicated at 15:00 + 15:30 and NEVER falsely marking 14:30 as occupied!).
 * - Each tile includes `time` & `endTime` (e.g. 17:00–18:00) so full closing hours are crystal clear.
 */
export function generateDaySlotGrid(params: {
  dateIso: string;
  workingHours: WeeklyWorkingHours;
  holidayMode?: HolidayMode;
  holidayRules?: Record<string, HolidayOverrideRule>;
  holidayEveHours?: DayTimeRange;
  specialDates?: BookingSpecialDate[];
  durationMinutes: number;
  bufferMinutes: number;
  occupiedSlots: OccupiedSlot[];
  nowDate?: Date;
}): DaySlotTile[] {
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
  } = params;

  const resolved = resolveDaySchedule({
    dateIso,
    workingHours,
    holidayMode,
    holidayRules,
    holidayEveHours,
    specialDates,
  });
  if (!resolved.enabled || resolved.shifts.length === 0) return [];

  const dur = Math.max(15, Number(durationMinutes) || 30);
  const buf = Math.max(0, Number(bufferMinutes) || 0);
  // Step matches service duration + buffer so every tile is a crisp, non-overlapping slot!
  const step = dur + buf;

  const now = params.nowDate || new Date();
  const isToday = toLocalIsoDate(now) === dateIso;
  const minAllowedToday = isToday ? now.getHours() * 60 + now.getMinutes() + 15 : -1;

  const occupiedRanges = (occupiedSlots || [])
    .filter((o) => o.date === dateIso)
    .map((o) => ({
      start: timeToMinutes(o.startTime),
      end: timeToMinutes(o.endTime) + buf,
    }));

  const breakRanges = resolved.breaks.map((br) => ({
    start: timeToMinutes(br.start),
    end: timeToMinutes(br.end),
  }));

  const seen = new Set<string>();
  const tiles: DaySlotTile[] = [];

  for (const shift of resolved.shifts) {
    const startMin = timeToMinutes(shift.start);
    const endMin = timeToMinutes(shift.end);
    for (let t = startMin; t + dur <= endMin; t += step) {
      if (isToday && t < minAllowedToday) continue;
      const timeStr = minutesToTime(t);
      if (seen.has(timeStr)) continue;
      seen.add(timeStr);

      const candidateEnd = t + dur;
      const endStr = minutesToTime(candidateEnd);
      const isBreak = breakRanges.some((b) => t < b.end && candidateEnd > b.start);
      if (isBreak) {
        tiles.push({ time: timeStr, endTime: endStr, status: 'break' });
        continue;
      }
      const isOccupied = occupiedRanges.some((o) => t < o.end && candidateEnd > o.start);
      tiles.push({ time: timeStr, endTime: endStr, status: isOccupied ? 'occupied' : 'available' });
    }
  }

  return tiles.sort((a, b) => a.time.localeCompare(b.time));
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
  nowDate?: Date;
}): string[] {
  return generateDaySlotGrid(params)
    .filter((tile) => tile.status === 'available')
    .map((tile) => tile.time);
}
