/**
 * SmartCalendar Pure Engine (DRY & Headless — UI-agnostic)
 * Computes:
 * - Daily custody resolution (with per-child granularity!)
 * - One-time swaps (without breaking future weekend rhythm) vs Two-way swaps vs Shift-forward swaps
 * - Editable Israeli school vacations & holidays
 * - Emergency / Special Periods (war, reserve duty, quarantine, medical, travel)
 * - Automatic yearly birthdays (children & parents) with age calculation
 * - Monthly & yearly Custody Balance stats
 * - Kid-friendly daily transparency message builder (WhatsApp / Share)
 */

import {
  CalendarChild,
  CalendarEventItem,
  CustodyPattern,
  CustodyPresetId,
  DayCustodyResolution,
  ParentRole,
  SchoolBreakItem,
  SchoolBreakSegment,
  SmartCalendarConfig,
  SpecialPeriodItem,
  SwapRequestItem,
} from '@/types/calendar';

export const HEBREW_DAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const HEBREW_DAYS_FULL = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const HEBREW_MONTHS = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];

export const SPECIAL_PERIOD_META: Record<
  SpecialPeriodItem['category'],
  { label: string; icon: string; color: string; bg: string }
> = {
  war: { label: 'מלחמה / מצב ביטחוני', icon: '🛡️', color: '#991b1b', bg: '#fef2f2' },
  reserve_duty: { label: 'מילואים', icon: '🎖️', color: '#3f6212', bg: '#f7fee7' },
  quarantine: { label: 'קורונה / בידוד', icon: '😷', color: '#9a3412', bg: '#fff7ed' },
  medical: { label: 'אשפוז / רפואי', icon: '🏥', color: '#075985', bg: '#f0f9ff' },
  travel: { label: 'נסיעה / חו״ל', icon: '✈️', color: '#5b21b6', bg: '#f5f3ff' },
  other: { label: 'אירוע מיוחד', icon: '⚡', color: '#334155', bg: '#f1f5f9' },
};

export function toYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** DRY Single Source of Truth: resolves the child's photo for the current parent (per-parent private photo first, then shared fallback). */
export function resolveChildAvatar(child?: { avatarUrl?: string; avatarByUser?: Record<string, string> } | null, currentUserId?: string | null): string | undefined {
  if (!child) return undefined;
  if (currentUserId && child.avatarByUser && child.avatarByUser[currentUserId]) {
    return child.avatarByUser[currentUserId];
  }
  return child.avatarUrl;
}

/** Returns the upcoming Saturday (or today if today is Saturday) in YYYY-MM-DD */
export function getNextSaturdayYMD(fromDate?: Date): string {
  const base = fromDate ? new Date(fromDate) : new Date();
  base.setHours(12, 0, 0, 0);
  const dow = base.getDay(); // 0=Sun..6=Sat
  const daysUntilSat = (6 - dow + 7) % 7;
  base.setDate(base.getDate() + daysUntilSat);
  return toYMD(base);
}

export function parseYMD(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

export function diffDays(ymdA: string, ymdB: string): number {
  const a = parseYMD(ymdA).getTime();
  const b = parseYMD(ymdB).getTime();
  return Math.round((a - b) / (1000 * 60 * 60 * 24));
}

export function isDateInRange(ymd: string, startDate: string, endDate?: string): boolean {
  const end = endDate || startDate;
  return ymd >= startDate && ymd <= end;
}

/**
 * Pure Conflict Detector: finds overlapping or same-hour events on a given day
 * (works seamlessly across both Shared Space layer and Private Personal layer!).
 */
export function detectDayTimeConflicts(dayEvents: CalendarEventItem[]): Set<string> {
  const conflictingIds = new Set<string>();
  const timed = dayEvents
    .filter((ev) => ev.time && /^\d{1,2}:\d{2}$/.test(ev.time))
    .map((ev) => {
      const [h, m] = ev.time!.split(':').map(Number);
      const startMin = h * 60 + m;
      let endMin = startMin + 45; // Default 45-min slot if no endTime
      if (ev.endTime && /^\d{1,2}:\d{2}$/.test(ev.endTime)) {
        const [eh, em] = ev.endTime.split(':').map(Number);
        const parsedEnd = eh * 60 + em;
        if (parsedEnd > startMin) endMin = parsedEnd;
      }
      return { id: ev.id, startMin, endMin };
    });

  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      const a = timed[i];
      const b = timed[j];
      if (a.startMin < b.endMin && b.startMin < a.endMin) {
        conflictingIds.add(a.id);
        conflictingIds.add(b.id);
      }
    }
  }
  return conflictingIds;
}

export const HOLIDAY_SCHOOL_YEARS = ['2026-2027', '2027-2028', '2028-2029'] as const;
export type HolidaySchoolYear = (typeof HOLIDAY_SCHOOL_YEARS)[number];

interface HolidayTemplateDef {
  seriesKey: string;
  title: string;
  defaultAssigned: ParentRole | 'split' | 'regular';
  defaultRotateYearly: boolean;
  datesByYear: Record<HolidaySchoolYear, { startDate: string; endDate: string }>;
}

export const ISRAELI_HOLIDAY_TEMPLATES: HolidayTemplateDef[] = [
  {
    seriesKey: 'hanukkah',
    title: 'חופשת חנוכה',
    defaultAssigned: 'regular',
    defaultRotateYearly: true,
    datesByYear: {
      '2026-2027': { startDate: '2026-12-06', endDate: '2026-12-13' },
      '2027-2028': { startDate: '2027-12-26', endDate: '2028-01-01' },
      '2028-2029': { startDate: '2028-12-14', endDate: '2028-12-20' },
    },
  },
  {
    seriesKey: 'purim',
    title: 'חופשת פורים',
    defaultAssigned: 'regular',
    defaultRotateYearly: true,
    datesByYear: {
      '2026-2027': { startDate: '2027-03-22', endDate: '2027-03-24' },
      '2027-2028': { startDate: '2028-03-11', endDate: '2028-03-13' },
      '2028-2029': { startDate: '2029-02-28', endDate: '2029-03-02' },
    },
  },
  {
    seriesKey: 'pesach',
    title: 'חופשת פסח',
    defaultAssigned: 'split',
    defaultRotateYearly: true,
    datesByYear: {
      '2026-2027': { startDate: '2027-04-14', endDate: '2027-04-29' },
      '2027-2028': { startDate: '2028-04-03', endDate: '2028-04-18' },
      '2028-2029': { startDate: '2029-03-23', endDate: '2029-04-07' },
    },
  },
  {
    seriesKey: 'independence',
    title: 'יום העצמאות',
    defaultAssigned: 'regular',
    defaultRotateYearly: true,
    datesByYear: {
      '2026-2027': { startDate: '2027-05-12', endDate: '2027-05-12' },
      '2027-2028': { startDate: '2028-05-02', endDate: '2028-05-02' },
      '2028-2029': { startDate: '2029-04-19', endDate: '2029-04-19' },
    },
  },
  {
    seriesKey: 'shavuot',
    title: 'חג שבועות',
    defaultAssigned: 'regular',
    defaultRotateYearly: true,
    datesByYear: {
      '2026-2027': { startDate: '2027-06-10', endDate: '2027-06-12' },
      '2027-2028': { startDate: '2028-05-30', endDate: '2028-06-01' },
      '2028-2029': { startDate: '2029-05-19', endDate: '2029-05-21' },
    },
  },
  {
    seriesKey: 'summer',
    title: 'חופש גדול (קיץ)',
    defaultAssigned: 'split',
    defaultRotateYearly: false, // Summer break is usually customized per year (camps, trips, agreements)
    datesByYear: {
      '2026-2027': { startDate: '2027-07-01', endDate: '2027-08-31' },
      '2027-2028': { startDate: '2028-07-01', endDate: '2028-08-31' },
      '2028-2029': { startDate: '2029-07-01', endDate: '2029-08-31' },
    },
  },
  {
    seriesKey: 'rosh_hashanah',
    title: 'ראש השנה',
    defaultAssigned: 'regular',
    defaultRotateYearly: true,
    datesByYear: {
      '2026-2027': { startDate: '2027-10-01', endDate: '2027-10-03' },
      '2027-2028': { startDate: '2028-09-20', endDate: '2028-09-22' },
      '2028-2029': { startDate: '2029-09-09', endDate: '2029-09-11' },
    },
  },
  {
    seriesKey: 'yom_kippur',
    title: 'יום כיפור',
    defaultAssigned: 'regular',
    defaultRotateYearly: true,
    datesByYear: {
      '2026-2027': { startDate: '2027-10-10', endDate: '2027-10-11' },
      '2027-2028': { startDate: '2028-09-29', endDate: '2028-09-30' },
      '2028-2029': { startDate: '2029-09-18', endDate: '2029-09-19' },
    },
  },
  {
    seriesKey: 'sukkot',
    title: 'חופשת סוכות',
    defaultAssigned: 'split',
    defaultRotateYearly: true,
    datesByYear: {
      '2026-2027': { startDate: '2027-10-15', endDate: '2027-10-23' },
      '2027-2028': { startDate: '2028-10-04', endDate: '2028-10-12' },
      '2028-2029': { startDate: '2029-09-23', endDate: '2029-10-01' },
    },
  },
];

export function inferHolidaySeriesKey(brk: SchoolBreakItem): string | undefined {
  if (brk.seriesKey) return brk.seriesKey;
  const id = (brk.id || '').toLowerCase();
  const title = brk.title || '';
  if (id.includes('hanukkah') || title.includes('חנוכה')) return 'hanukkah';
  if (id.includes('purim') || title.includes('פורים')) return 'purim';
  if (id.includes('pesach') || title.includes('פסח')) return 'pesach';
  if (id.includes('indep') || title.includes('עצמאות')) return 'independence';
  if (id.includes('shavuot') || title.includes('שבועות')) return 'shavuot';
  if (id.includes('summer') || title.includes('גדול') || title.includes('קיץ')) return 'summer';
  if (id.includes('rosh') || title.includes('ראש השנה')) return 'rosh_hashanah';
  if (id.includes('kippur') || title.includes('כיפור')) return 'yom_kippur';
  if (id.includes('sukkot') || title.includes('סוכות')) return 'sukkot';
  return undefined;
}

export function inferHolidaySchoolYear(brk: SchoolBreakItem): HolidaySchoolYear {
  if (brk.schoolYear && (HOLIDAY_SCHOOL_YEARS as readonly string[]).includes(brk.schoolYear)) {
    return brk.schoolYear as HolidaySchoolYear;
  }
  const d = brk.startDate || '';
  if (d >= '2028-11-01') return '2028-2029';
  if (d >= '2027-11-01') return '2027-2028';
  return '2026-2027';
}

/** Pre-seeded editable Israeli holidays & school breaks (2026-2027 baseline with automatic multi-year rotation) */
export function getDefaultIsraeliSchoolBreaks(): SchoolBreakItem[] {
  return ISRAELI_HOLIDAY_TEMPLATES.map((tpl) => {
    const dates = tpl.datesByYear['2026-2027'];
    return {
      id: `il_${tpl.seriesKey}_2026-2027`,
      title: tpl.title,
      startDate: dates.startDate,
      endDate: dates.endDate,
      assignedParent: tpl.defaultAssigned,
      seriesKey: tpl.seriesKey,
      schoolYear: '2026-2027',
      rotateYearly: tpl.defaultRotateYearly,
    };
  });
}

export function buildCustodyPreset(preset: CustodyPresetId, anchorDate?: string): CustodyPattern {
  const anchor = anchorDate || getNextSaturdayYMD();
  switch (preset) {
    case 'primary_midweek_alt_wknd':
      return {
        preset,
        weekdayAssignments: { 0: 'parent_a', 1: 'parent_a', 2: 'parent_b', 3: 'parent_a', 4: 'parent_a', 5: 'parent_a', 6: 'parent_a' },
        weekendAlternating: true,
        weekendAnchorDate: anchor,
        weekendAnchorParent: 'parent_a',
        handoverTime: '16:00',
      };
    case 'primary_alt_wknd':
      return {
        preset,
        weekdayAssignments: { 0: 'parent_a', 1: 'parent_a', 2: 'parent_a', 3: 'parent_a', 4: 'parent_a', 5: 'parent_a', 6: 'parent_a' },
        weekendAlternating: true,
        weekendAnchorDate: anchor,
        weekendAnchorParent: 'parent_a',
        handoverTime: '16:00',
      };
    case 'equal_2_2_3':
    case 'equal_2_2_5_5':
      return {
        preset,
        weekdayAssignments: { 0: 'parent_a', 1: 'parent_a', 2: 'parent_b', 3: 'parent_b', 4: 'parent_a', 5: 'parent_a', 6: 'parent_a' },
        weekendAlternating: true,
        weekendAnchorDate: anchor,
        weekendAnchorParent: 'parent_a',
        handoverTime: '16:00',
      };
    case 'equal_alt_weeks':
      return {
        preset,
        weekdayAssignments: { 0: 'parent_a', 1: 'parent_a', 2: 'parent_a', 3: 'parent_a', 4: 'parent_a', 5: 'parent_a', 6: 'parent_a' },
        weekendAlternating: true,
        weekendAnchorDate: anchor,
        weekendAnchorParent: 'parent_a',
        handoverTime: '16:00',
      };
    default:
      return {
        preset: 'custom',
        weekdayAssignments: { 0: 'parent_a', 1: 'parent_b', 2: 'parent_a', 3: 'parent_b', 4: 'parent_a', 5: 'parent_a', 6: 'parent_a' },
        weekendAlternating: true,
        weekendAnchorDate: anchor,
        weekendAnchorParent: 'parent_a',
        handoverTime: '16:00',
      };
  }
}

export function createDefaultCalendarConfig(myName: string, myUserId?: string, partnerName?: string, partnerUserId?: string): SmartCalendarConfig {
  const hasPartner = Boolean(partnerUserId);
  return {
    mode: 'parenting',
    isSoloMode: !hasPartner,
    parents: {
      parent_a: {
        role: 'parent_a',
        name: myName || 'הורה א׳',
        userId: myUserId,
        color: '#2563eb',
      },
      parent_b: {
        role: 'parent_b',
        name: partnerName || 'הורה ב׳',
        userId: partnerUserId,
        color: '#9333ea',
      },
    },
    children: [],
    custodyPattern: buildCustodyPreset('primary_midweek_alt_wknd'),
    schoolBreaks: getDefaultIsraeliSchoolBreaks(),
    specialPeriods: [],
    activities: [],
    alimony: {
      enabled: false,
      payingParent: 'parent_b',
      dueDayOfMonth: 10,
      paidMonths: {},
    },
    handoverBag: [
      { id: 'bag_1', label: 'בגדים להחלפה ופיג׳מה', checked: false },
      { id: 'bag_2', label: 'תרופות / משאף (אם צריך)', checked: false },
      { id: 'bag_3', label: 'מטען לטלפון / שעון', checked: false },
      { id: 'bag_4', label: 'ציוד לחוגים / בית ספר', checked: false },
    ],
  };
}

function flipParent(role: ParentRole): ParentRole {
  return role === 'parent_a' ? 'parent_b' : 'parent_a';
}

function resolveCycleParent(
  weeksDiff: number,
  cycle: '1_1' | '1_2' | '2_1' | 'custom',
  anchorParent: ParentRole,
  shouldFlipCycle: boolean,
  customAnchorCount?: number,
  customOtherCount?: number
): ParentRole {
  let base: ParentRole;
  if (cycle === 'custom') {
    const a = Math.max(1, Math.min(8, customAnchorCount || 1));
    const b = Math.max(1, Math.min(8, customOtherCount || 1));
    const len = a + b;
    const mod = ((weeksDiff % len) + len) % len;
    base = mod < a ? anchorParent : flipParent(anchorParent);
  } else if (cycle === '1_2') {
    const mod = ((weeksDiff % 3) + 3) % 3;
    base = mod === 0 ? anchorParent : flipParent(anchorParent);
  } else if (cycle === '2_1') {
    const mod = ((weeksDiff % 3) + 3) % 3;
    base = mod === 0 || mod === 1 ? anchorParent : flipParent(anchorParent);
  } else {
    const mod = ((weeksDiff % 2) + 2) % 2;
    base = mod === 0 ? anchorParent : flipParent(anchorParent);
  }
  return shouldFlipCycle ? flipParent(base) : base;
}

/**
 * Computes base parent from repeating custody pattern (accounting for any approved 'shift_forward' swaps up to this date)
 */
function resolveBasePatternParent(
  ymd: string,
  pattern: CustodyPattern,
  approvedShiftSwaps: SwapRequestItem[]
): ParentRole {
  const dateObj = parseYMD(ymd);
  const dow = dateObj.getDay(); // 0=Sun..6=Sat

  // Count how many shift_forward swaps took effect on or before this date
  const shiftFlips = approvedShiftSwaps.filter((s) => s.targetDate <= ymd).length;
  const shouldFlipCycle = shiftFlips % 2 === 1;

  const effectiveCycle: '1_1' | '1_2' | '2_1' | 'fixed' | 'custom' =
    pattern.weekendCycle || (pattern.weekendAlternating ? '1_1' : 'fixed');

  // Alternating full weeks preset (supports 1:1, 1:2, 2:1, custom X:Y)
  if (pattern.preset === 'equal_alt_weeks') {
    const anchor = parseYMD(pattern.weekendAnchorDate || ymd);
    const anchorSun = new Date(anchor);
    anchorSun.setDate(anchor.getDate() - anchor.getDay());
    const curSun = new Date(dateObj);
    curSun.setDate(dateObj.getDate() - dow);
    const weeksDiff = Math.round((curSun.getTime() - anchorSun.getTime()) / (1000 * 60 * 60 * 24 * 7));
    const cycleToUse = effectiveCycle === 'fixed' ? '1_1' : effectiveCycle;
    return resolveCycleParent(
      weeksDiff,
      cycleToUse,
      pattern.weekendAnchorParent,
      shouldFlipCycle,
      pattern.customWeekendAnchorCount,
      pattern.customWeekendOtherCount
    );
  }

  // Alternating weekends (Friday = 5, Saturday = 6) with 1:1, 1:2, 2:1, or custom X:Y cycle
  if (effectiveCycle !== 'fixed' && (dow === 5 || dow === 6)) {
    const anchor = parseYMD(pattern.weekendAnchorDate || ymd);
    const anchorFri = new Date(anchor);
    anchorFri.setDate(anchor.getDate() - ((anchor.getDay() + 2) % 7));
    const curFri = new Date(dateObj);
    curFri.setDate(dateObj.getDate() - ((dow + 2) % 7));
    const weeksDiff = Math.round((curFri.getTime() - anchorFri.getTime()) / (1000 * 60 * 60 * 24 * 7));
    return resolveCycleParent(
      weeksDiff,
      effectiveCycle,
      pattern.weekendAnchorParent,
      shouldFlipCycle,
      pattern.customWeekendAnchorCount,
      pattern.customWeekendOtherCount
    );
  }

  // Regular weekday assignment
  return pattern.weekdayAssignments[dow] || 'parent_a';
}

/**
 * Builds smart, Israeli-agreement-friendly default split segments for any holiday or school break.
 * Used both when the user clicks "✂️ פיצול" in Settings and as a safe fallback in custody resolution.
 */
export function buildDefaultBreakSegments(brk: SchoolBreakItem): SchoolBreakSegment[] {
  const start = parseYMD(brk.startDate);
  const end = parseYMD(brk.endDate);
  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);

  if (totalDays <= 1) {
    return [
      {
        id: `${brk.id}_seg_1`,
        label: 'כל החג',
        startDate: brk.startDate,
        endDate: brk.endDate,
        assignedParent: 'parent_a',
      },
    ];
  }

  const midOffset = Math.max(0, Math.floor(totalDays / 2) - 1);
  const firstEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate() + midOffset);
  const secondStart = new Date(firstEnd.getFullYear(), firstEnd.getMonth(), firstEnd.getDate() + 1);

  const t = brk.title || '';
  let label1 = 'חלק ראשון';
  let label2 = 'חלק שני';
  if (t.includes('סוכות')) {
    label1 = 'חג ראשון וחול המועד';
    label2 = 'חג שני ושמחת תורה';
  } else if (t.includes('פסח')) {
    label1 = 'חג ראשון (ליל הסדר)';
    label2 = 'חג שני (שביעי של פסח)';
  } else if (t.includes('ראש השנה')) {
    label1 = 'ערב חג ויום א׳';
    label2 = 'יום ב׳ והמשך';
  } else if (t.includes('גדול') || t.includes('קיץ')) {
    label1 = 'חצי ראשון (תחילת החופש)';
    label2 = 'חצי שני (עד חזרה למסגרות)';
  } else if (t.includes('חנוכה')) {
    label1 = 'חצי ראשון של חנוכה';
    label2 = 'חצי שני של חנוכה';
  }

  return [
    {
      id: `${brk.id}_seg_1`,
      label: label1,
      startDate: brk.startDate,
      endDate: toYMD(firstEnd),
      assignedParent: 'parent_a',
    },
    {
      id: `${brk.id}_seg_2`,
      label: label2,
      startDate: toYMD(secondStart),
      endDate: brk.endDate,
      assignedParent: 'parent_b',
    },
  ];
}

export interface ExpandedSchoolBreakItem extends SchoolBreakItem {
  /** True when this year's holiday was automatically computed via yearly rotation (not yet manually edited) */
  isAutoProjected?: boolean;
}

const expandedBreaksCache = new WeakMap<SchoolBreakItem[], ExpandedSchoolBreakItem[]>();

/**
 * Single Source of Truth for multi-year Israeli holidays & school breaks:
 * - Expands saved breaks across 2026-2027, 2027-2028, 2028-2029
 * - Automatically alternates Parent A <-> Parent B (and split segments!) when `rotateYearly` is enabled
 * - Respects `isOneTimeOverride` so a single-year waiver/exception NEVER breaks future years' rotation
 * - WeakMap-memoized by array reference so calling `resolveDayCustody` 100x on a month grid is instantaneous!
 */
export function expandSchoolBreaksWithRotation(
  savedBreaks: SchoolBreakItem[]
): ExpandedSchoolBreakItem[] {
  if (Array.isArray(savedBreaks)) {
    const cached = expandedBreaksCache.get(savedBreaks);
    if (cached) return cached;
  }
  const result: ExpandedSchoolBreakItem[] = [];
  const customBreaks: ExpandedSchoolBreakItem[] = [];
  const bySeriesAndYear = new Map<string, SchoolBreakItem>();

  (savedBreaks || []).forEach((raw) => {
    if (raw.isCustom) {
      customBreaks.push({ ...raw, isAutoProjected: false });
      return;
    }
    const seriesKey = inferHolidaySeriesKey(raw);
    if (!seriesKey) {
      customBreaks.push({ ...raw, isAutoProjected: false });
      return;
    }
    const schoolYear = inferHolidaySchoolYear(raw);
    const tpl = ISRAELI_HOLIDAY_TEMPLATES.find((t) => t.seriesKey === seriesKey);
    const normalized: SchoolBreakItem = {
      ...raw,
      seriesKey,
      schoolYear,
      rotateYearly:
        raw.rotateYearly !== undefined
          ? raw.rotateYearly
          : tpl
            ? tpl.defaultRotateYearly
            : true,
    };
    bySeriesAndYear.set(`${seriesKey}__${schoolYear}`, normalized);
  });

  ISRAELI_HOLIDAY_TEMPLATES.forEach((tpl) => {
    // Track the latest non-one-time anchor as we walk forward through school years
    let activeAnchor: { yearIdx: number; item: SchoolBreakItem } | null = null;

    HOLIDAY_SCHOOL_YEARS.forEach((yr, yrIdx) => {
      const explicit = bySeriesAndYear.get(`${tpl.seriesKey}__${yr}`);
      const dates = tpl.datesByYear[yr];

      if (explicit) {
        // Keep exact saved item (if legacy 2026-09 Rosh/Kippur/Sukkot already passed, still show it on 2026-2027 or use template dates if user hasn't customized dates)
        const item: ExpandedSchoolBreakItem = {
          ...explicit,
          id: explicit.id || `il_${tpl.seriesKey}_${yr}`,
          title: explicit.title || tpl.title,
          seriesKey: tpl.seriesKey,
          schoolYear: yr,
          isAutoProjected: false,
        };
        result.push(item);
        if (!explicit.isOneTimeOverride) {
          activeAnchor = { yearIdx: yrIdx, item };
        }
        return;
      }

      // No explicit record for this year: project automatically from activeAnchor if rotateYearly is ON!
      if (activeAnchor && activeAnchor.item.rotateYearly && activeAnchor.item.assignedParent !== 'regular') {
        const diff = yrIdx - activeAnchor.yearIdx;
        const shouldFlip = diff % 2 !== 0;
        const baseItem = activeAnchor.item;

        let nextAssigned = baseItem.assignedParent;
        if (shouldFlip && (baseItem.assignedParent === 'parent_a' || baseItem.assignedParent === 'parent_b')) {
          nextAssigned = flipParent(baseItem.assignedParent);
        }

        const projected: ExpandedSchoolBreakItem = {
          id: `il_${tpl.seriesKey}_${yr}`,
          title: tpl.title,
          startDate: dates.startDate,
          endDate: dates.endDate,
          assignedParent: nextAssigned,
          seriesKey: tpl.seriesKey,
          schoolYear: yr,
          rotateYearly: true,
          isAutoProjected: true,
        };

        if (nextAssigned === 'split') {
          const defaultSegs = buildDefaultBreakSegments(projected);
          const baseSegs =
            baseItem.segments && baseItem.segments.length > 0
              ? baseItem.segments
              : buildDefaultBreakSegments(baseItem);
          // Match base segment parent order & flip on odd years!
          projected.segments = defaultSegs.map((seg, idx) => {
            const refParent = baseSegs[idx]?.assignedParent || seg.assignedParent;
            const flippedParent =
              shouldFlip && (refParent === 'parent_a' || refParent === 'parent_b')
                ? flipParent(refParent)
                : refParent;
            return {
              ...seg,
              label: baseSegs[idx]?.label || seg.label,
              assignedParent: flippedParent,
            };
          });
        }

        result.push(projected);
      } else {
        // Default unconfigured entry for this year (e.g. Summer Break with rotateYearly=false, or 'regular')
        result.push({
          id: `il_${tpl.seriesKey}_${yr}`,
          title: tpl.title,
          startDate: dates.startDate,
          endDate: dates.endDate,
          assignedParent: tpl.defaultAssigned === 'split' && tpl.seriesKey === 'summer' ? 'regular' : tpl.defaultAssigned,
          seriesKey: tpl.seriesKey,
          schoolYear: yr,
          rotateYearly: activeAnchor ? activeAnchor.item.rotateYearly : tpl.defaultRotateYearly,
          isAutoProjected: true,
        });
      }
    });
  });

  const combined = [...result, ...customBreaks];
  if (Array.isArray(savedBreaks)) {
    expandedBreaksCache.set(savedBreaks, combined);
  }
  return combined;
}

/**
 * Resolves exact custody for a specific date (YYYY-MM-DD), supporting:
 * 1. Base custody pattern (+ shift_forward cycle shifts)
 * 2. School breaks / holidays (when explicitly assigned to parent_a or parent_b)
 * 3. Approved / solo-recorded swaps (one_time & two_way, per-child or all children)
 * 4. Emergency / special periods (highest priority override, per-child or all children)
 */
export function resolveDayCustody(
  ymd: string,
  config: SmartCalendarConfig,
  swaps: SwapRequestItem[]
): DayCustodyResolution {
  const activeSwaps = swaps.filter(
    (s) => s.status === 'approved' || s.status === 'recorded_solo'
  );
  const shiftSwaps = activeSwaps.filter((s) => s.type === 'shift_forward');
  const childKeys = config.children.length > 0 ? config.children.map((c) => c.id) : ['all'];

  // 1. Base pattern
  const baseParent = resolveBasePatternParent(ymd, config.custodyPattern, shiftSwaps);
  const byChild: Record<string, ParentRole> = {};
  childKeys.forEach((cid) => {
    byChild[cid] = baseParent;
  });
  let source: DayCustodyResolution['source'] = 'pattern';

  // 2. School Break / Holiday (supports full parent assignment, granular custom split segments, AND automatic multi-year rotation!)
  const expandedSchoolBreaks = expandSchoolBreaksWithRotation(config.schoolBreaks || []);
  const activeSchoolBreak = expandedSchoolBreaks.find((b) =>
    isDateInRange(ymd, b.startDate, b.endDate)
  );
  if (activeSchoolBreak) {
    if (activeSchoolBreak.assignedParent === 'parent_a' || activeSchoolBreak.assignedParent === 'parent_b') {
      childKeys.forEach((cid) => {
        byChild[cid] = activeSchoolBreak.assignedParent as ParentRole;
      });
      source = 'school_break';
    } else if (activeSchoolBreak.assignedParent === 'split') {
      const segs =
        activeSchoolBreak.segments && activeSchoolBreak.segments.length > 0
          ? activeSchoolBreak.segments
          : buildDefaultBreakSegments(activeSchoolBreak);
      const matchedSeg = segs.find((seg) => isDateInRange(ymd, seg.startDate, seg.endDate));
      if (matchedSeg && (matchedSeg.assignedParent === 'parent_a' || matchedSeg.assignedParent === 'parent_b')) {
        childKeys.forEach((cid) => {
          byChild[cid] = matchedSeg.assignedParent as ParentRole;
        });
        source = 'school_break';
      }
    }
  }

  // 3. One-time & Two-way swaps (applied chronologically so newer swaps win)
  const appliedSwaps: SwapRequestItem[] = [];
  const sortedSwaps = [...activeSwaps].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const sw of sortedSwaps) {
    if (sw.type === 'shift_forward') continue;
    const targets = sw.childIds === 'all' ? childKeys : sw.childIds;

    if (isDateInRange(ymd, sw.targetDate, sw.endDate)) {
      targets.forEach((cid) => {
        if (byChild[cid] !== undefined) byChild[cid] = sw.toParent;
      });
      appliedSwaps.push(sw);
      source = 'swap';
    } else if (sw.type === 'two_way' && sw.returnDate && isDateInRange(ymd, sw.returnDate, sw.returnEndDate)) {
      targets.forEach((cid) => {
        if (byChild[cid] !== undefined) byChild[cid] = sw.fromParent;
      });
      appliedSwaps.push(sw);
      source = 'swap';
    }
  }

  // 4. Special / Emergency periods (highest priority)
  const activeSpecialPeriod = (config.specialPeriods || []).find((sp) =>
    isDateInRange(ymd, sp.startDate, sp.endDate)
  );
  if (activeSpecialPeriod && activeSpecialPeriod.overrideParent) {
    const targets = activeSpecialPeriod.childIds === 'all' ? childKeys : activeSpecialPeriod.childIds;
    targets.forEach((cid) => {
      if (byChild[cid] !== undefined) byChild[cid] = activeSpecialPeriod.overrideParent!;
    });
    source = 'special_period';
  }

  const uniqueParents = new Set(Object.values(byChild));
  const overallParent: ParentRole | 'split' =
    uniqueParents.size === 1 ? (Array.from(uniqueParents)[0] as ParentRole) : 'split';

  // If swaps cancelled each other out and returned the day to its original base parent,
  // clear the 'swap' badge so swapping back doesn't leave a stale 🔄 icon!
  if (source === 'swap' && overallParent === baseParent) {
    source = 'pattern';
  }

  return {
    date: ymd,
    overallParent,
    byChild,
    source,
    activeSpecialPeriod,
    activeSchoolBreak,
    appliedSwaps,
  };
}

/** Finds all birthdays (children + parents) occurring on a given YYYY-MM-DD */
export function getBirthdaysForDate(
  ymd: string,
  config: SmartCalendarConfig
): Array<{ name: string; age: number | null; isChild: boolean; emoji: string }> {
  const [curY, curM, curD] = ymd.split('-').map(Number);
  const results: Array<{ name: string; age: number | null; isChild: boolean; emoji: string }> = [];

  const checkPerson = (name: string, birthDate: string | undefined, isChild: boolean, emoji: string) => {
    if (!birthDate) return;
    const [bY, bM, bD] = birthDate.split('-').map(Number);
    if (bM === curM && bD === curD) {
      const age = bY && curY >= bY ? curY - bY : null;
      results.push({ name, age, isChild, emoji });
    }
  };

  (config.children || []).forEach((c) => checkPerson(c.name, c.birthDate, true, c.emoji || '🎂'));
  checkPerson(config.parents.parent_a.name, config.parents.parent_a.birthDate, false, '🎉');
  checkPerson(config.parents.parent_b.name, config.parents.parent_b.birthDate, false, '🎉');

  return results;
}

/** Computes monthly custody balance stats (number of days for Parent A, Parent B, and Split) */
export function computeMonthlyCustodyStats(
  year: number,
  monthIndex: number, // 0..11
  config: SmartCalendarConfig,
  swaps: SwapRequestItem[]
): { parentADays: number; parentBDays: number; splitDays: number; totalDays: number } {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  let parentADays = 0;
  let parentBDays = 0;
  let splitDays = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = toYMD(new Date(year, monthIndex, d, 12));
    const res = resolveDayCustody(ymd, config, swaps);
    if (res.overallParent === 'parent_a') parentADays++;
    else if (res.overallParent === 'parent_b') parentBDays++;
    else splitDays++;
  }

  return { parentADays, parentBDays, splitDays, totalDays: daysInMonth };
}

/**
 * Builds a warm, calm, kid-safe daily schedule message for WhatsApp / SMS transparency!
 * Never exposes alimony, finances, or parent disputes.
 */
export function buildKidDailyMessage(
  child: CalendarChild | null,
  ymd: string,
  resolution: DayCustodyResolution,
  config: SmartCalendarConfig,
  dayEvents: CalendarEventItem[]
): string {
  const dateObj = parseYMD(ymd);
  const dayName = HEBREW_DAYS_FULL[dateObj.getDay()];
  const formattedDate = `${dateObj.getDate()}.${dateObj.getMonth() + 1}`;
  const targetKey = child ? child.id : 'all';
  const hostRole = resolution.byChild[targetKey] || (resolution.overallParent === 'split' ? 'parent_a' : resolution.overallParent);
  const hostName = config.parents[hostRole]?.name || 'ההורה';
  const handoverTime = config.custodyPattern.handoverTime;

  const lines: string[] = [];
  lines.push(child ? `היי ${child.name} 💙` : 'היי ילדים אהובים 💙');
  lines.push(
    `היום (יום ${dayName}, ${formattedDate}) ${child ? 'את/ה' : 'אתם'} אצל ${hostName}${
      handoverTime ? ` (מעבר/איסוף בסביבות ${handoverTime})` : ''
    }.`
  );

  // Relevant activities for this day of week
  const dow = dateObj.getDay();
  const kidActivities = (config.activities || []).filter(
    (act) => act.daysOfWeek.includes(dow) && (!child || act.childId === child.id)
  );
  if (kidActivities.length > 0) {
    const actText = kidActivities
      .map((a) => `${a.title}${a.time ? ` ב-${a.time}` : ''}${a.location ? ` (${a.location})` : ''}`)
      .join(', ');
    lines.push(`🏅 חוגים היום: ${actText}`);
  }

  // Relevant events/appointments
  const relevantEvents = dayEvents.filter(
    (ev) => ev.childIds === 'all' || !child || ev.childIds.includes(child.id)
  );
  if (relevantEvents.length > 0) {
    const evText = relevantEvents
      .map((e) => `${e.title}${e.time ? ` ב-${e.time}` : ''}`)
      .join(', ');
    lines.push(`📌 תורים ואירועים: ${evText}`);
  }

  // Handover bag reminder (only items not yet checked)
  const bagItems = (config.handoverBag || []).filter((b) => !b.childId || !child || b.childId === child.id);
  if (bagItems.length > 0) {
    lines.push(`🎒 לא לשכוח בתיק: ${bagItems.slice(0, 4).map((b) => b.label).join(', ')}`);
  }

  lines.push('יום מקסים! ✨');
  return lines.join('\n');
}

export function buildWhatsAppLink(phone: string | undefined, text: string): string {
  const encoded = encodeURIComponent(text);
  if (!phone) return `https://wa.me/?text=${encoded}`;
  const digits = phone.replace(/[^\d]/g, '');
  const intl = digits.startsWith('0') ? `972${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}?text=${encoded}`;
}
