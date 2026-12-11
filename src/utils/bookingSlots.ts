import type { WeeklyWorkingHours } from '@/types/booking';

export interface OccupiedSlot {
  date: string;      // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
}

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
}> {
  const result = [];
  const base = new Date();
  base.setHours(12, 0, 0, 0);
  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const dow = d.getDay();
    result.push({
      iso: toLocalIsoDate(d),
      dayOfWeek: dow,
      dayShort: HEB_DAYS_SHORT[dow],
      dayFull: HEB_DAYS_FULL[dow],
      dayNum: d.getDate(),
      monthNum: d.getMonth() + 1,
      isToday: i === 0,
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
 * Pure slot generator (DRY Single Source of Truth used by both client UI & server double-booking check).
 */
export function generateAvailableSlots(params: {
  dateIso: string;
  workingHours: WeeklyWorkingHours;
  durationMinutes: number;
  bufferMinutes: number;
  occupiedSlots: OccupiedSlot[];
  nowDate?: Date;
}): string[] {
  const { dateIso, workingHours, durationMinutes, bufferMinutes, occupiedSlots } = params;
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3) return [];

  const targetDate = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  const dow = String(targetDate.getDay());
  const dayConfig = workingHours?.[dow];
  if (!dayConfig || !dayConfig.enabled) return [];

  const startMin = timeToMinutes(dayConfig.start);
  const endMin = timeToMinutes(dayConfig.end);
  const dur = Math.max(10, Number(durationMinutes) || 30);
  const buf = Math.max(0, Number(bufferMinutes) || 0);
  const step = Math.min(30, dur <= 15 ? 15 : dur <= 20 ? 20 : 30);

  // Filter out past times if date is today
  const now = params.nowDate || new Date();
  const isToday = toLocalIsoDate(now) === dateIso;
  const minAllowedToday = isToday ? now.getHours() * 60 + now.getMinutes() + 15 : -1;

  const dayBusy = (occupiedSlots || [])
    .filter((o) => o.date === dateIso)
    .map((o) => ({
      start: timeToMinutes(o.startTime),
      end: timeToMinutes(o.endTime) + buf,
    }));

  const available: string[] = [];
  for (let t = startMin; t + dur <= endMin; t += step) {
    if (isToday && t < minAllowedToday) continue;
    const candidateEnd = t + dur;
    const overlaps = dayBusy.some((b) => t < b.end && candidateEnd > b.start);
    if (!overlaps) {
      available.push(minutesToTime(t));
    }
  }
  return available;
}
