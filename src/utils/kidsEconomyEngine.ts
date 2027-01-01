'use client';

/**
 * Unified Kids Economy & Supercharged Learning Engine (Single Source of Truth — DRY Rule 2 & 4)
 *
 * Design Principles (Roblox + Fortnite + Apple):
 * 1. ZERO Hard Daily Cap: Kids NEVER hit a frustrating "0 XP — come back tomorrow" wall.
 * 2. Learning Rides ON TOP of Play:
 *    - In-game action gives steady, fun base XP (~35–55 XP/stage) + generous Coins for skins/eggs/emotes.
 *    - Cracking exam/study questions inside the game awards +18 XP each (80% of total stage XP!).
 *    - Completing a quick 2-minute Exam / Word Practice awards strong direct XP (+80–120 XP) AND
 *      activates a 10-minute `⚡ ×2.5 SUPERCHARGED XP` boost in Adventure & Arena!
 * 3. Full Parent Transparency: Provides a live reward menu + mathematical goal forecast so parents
 *    never guess arbitrary goal numbers.
 */

export const KIDS_SUPERCHARGE_DURATION_MS = 15 * 60 * 1000; // 15 minutes (with live countdown timer!)
export const KIDS_SUPERCHARGE_MULTIPLIER = 2.5;

export const KIDS_ECONOMY_RATES = {
  /** Exam mastery milestone chests (50% / 80% / 100% — total 650 XP per exam!) */
  examMilestoneXp: {
    50: 100,
    80: 200,
    100: 350,
  },
  examMilestoneCoins: {
    50: 400,
    80: 900,
    100: 2000,
  },
  /** Quick word practice / spelling / daily study session */
  wordPracticeBaseXp: 80,
  wordPracticeExamBonusMultiplier: 1.5, // 120 XP when an exam is within 7 days!
  /** Action gameplay (zero daily cap, steady base + strong quiz crack bonus) */
  adventureEnemyBaseXp: 3,
  adventureBossBaseXp: 16,
  adventureQuizCrackXp: 18,
  arenaBossBaseXp: 40,
  /** Recommended parent task defaults */
  parentTaskDefaults: {
    privateLesson: 100,
    examPrep: 80,
    dailyTask: 50,
    quickTask: 30,
  },
} as const;

export interface KidsSuperchargeState {
  active: boolean;
  multiplier: number;
  remainingMs: number;
  expiresAt: number;
  sourceLabel: string;
}

const SUPERCHARGE_STORAGE_PREFIX = 'myspace_kids_supercharge_v1';

function getSuperchargeKey(layerId: string, userId: string): string {
  return `${SUPERCHARGE_STORAGE_PREFIX}:${layerId}:${userId}`;
}

/**
 * Activates (or extends) a 10-minute `⚡ ×2.5 Supercharged XP` window for the child
 * right after completing a word/spelling/study round.
 */
export function activateKidsSupercharge(
  layerId: string,
  userId: string,
  sourceLabel = 'תרגול הכתבה',
  durationMs = KIDS_SUPERCHARGE_DURATION_MS,
  multiplier = KIDS_SUPERCHARGE_MULTIPLIER
): KidsSuperchargeState {
  const now = Date.now();
  const expiresAt = now + Math.max(60_000, durationMs);
  const state: KidsSuperchargeState = {
    active: true,
    multiplier,
    remainingMs: expiresAt - now,
    expiresAt,
    sourceLabel,
  };
  if (typeof window !== 'undefined' && layerId && userId) {
    try {
      window.localStorage.setItem(
        getSuperchargeKey(layerId, userId),
        JSON.stringify({ expiresAt, multiplier, sourceLabel })
      );
    } catch {}
  }
  return state;
}

export function getActiveKidsSupercharge(layerId?: string, userId?: string): KidsSuperchargeState {
  const inactive: KidsSuperchargeState = {
    active: false,
    multiplier: 1,
    remainingMs: 0,
    expiresAt: 0,
    sourceLabel: '',
  };
  if (typeof window === 'undefined' || !layerId || !userId) return inactive;
  try {
    const raw = window.localStorage.getItem(getSuperchargeKey(layerId, userId));
    if (!raw) return inactive;
    const parsed = JSON.parse(raw);
    const expiresAt = Number(parsed?.expiresAt || 0);
    const remainingMs = expiresAt - Date.now();
    if (remainingMs <= 0) {
      window.localStorage.removeItem(getSuperchargeKey(layerId, userId));
      return inactive;
    }
    return {
      active: true,
      multiplier: Math.max(1, Number(parsed?.multiplier || KIDS_SUPERCHARGE_MULTIPLIER)),
      remainingMs,
      expiresAt,
      sourceLabel: String(parsed?.sourceLabel || 'תרגול לימודי'),
    };
  } catch {
    return inactive;
  }
}

export function applyKidsSupercharge(
  baseXp: number,
  layerId?: string,
  userId?: string
): { finalXp: number; baseXp: number; bonusXp: number; multiplier: number; supercharge: KidsSuperchargeState } {
  const safeBase = Math.max(0, Math.round(baseXp));
  const supercharge = getActiveKidsSupercharge(layerId, userId);
  if (!supercharge.active || supercharge.multiplier <= 1 || safeBase === 0) {
    return { finalXp: safeBase, baseXp: safeBase, bonusXp: 0, multiplier: 1, supercharge };
  }
  const finalXp = Math.round(safeBase * supercharge.multiplier);
  return {
    finalXp,
    baseXp: safeBase,
    bonusXp: Math.max(0, finalXp - safeBase),
    multiplier: supercharge.multiplier,
    supercharge,
  };
}

export function formatSuperchargeRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export interface KidsRewardMenuRow {
  icon: string;
  label: string;
  xpText: string;
  note: string;
}

export const KIDS_REWARD_MENU_ROWS: KidsRewardMenuRow[] = [
  {
    icon: '🏆',
    label: 'שליטה במבחן הכתבה (50% / 80% / 100%)',
    xpText: '+100 / +200 / +350 ⭐',
    note: 'סה״כ 650⭐ למבחן שלם',
  },
  {
    icon: '📖',
    label: 'תרגול מילים / הכתבה / אתגר יומי',
    xpText: '+80 עד +120 ⭐',
    note: 'מדליק ⚡ ×2.5 למשחקים ל-10 דק׳',
  },
  {
    icon: '📚',
    label: 'שיעור פרטי / מטלת הורה (ברירת מחדל)',
    xpText: '+50 עד +100 ⭐',
    note: 'ניתן לשינוי ב-1-Tap על כל משימה',
  },
  {
    icon: '⚔️',
    label: 'שלב משחק (הרפתקאות / זירת בוסים)',
    xpText: '+40–55 ⭐ (×2.5 = ~120⭐)',
    note: 'אפס מכסה יומית + שאלות מבחן בפנים',
  },
];

export type GoalRealismStatus = 'too_easy' | 'balanced' | 'challenging' | 'unrealistic';

export interface ParentGoalForecast {
  avgDailyXp: number;
  remainingXp: number;
  projectedDays: number;
  targetDays: number | null;
  recommendedRelaxed: number;
  recommendedBalanced: number;
  recommendedChallenge: number;
  realismStatus: GoalRealismStatus;
  realismLabel: string;
  realismColor: string;
  realismBg: string;
}

export const DEFAULT_DAILY_GAME_XP_BUDGET = 450;

export interface UnifiedGameXpTaperResult {
  finalXp: number;
  tier: 'pure_study' | 'full' | 'steady' | 'marathon';
  factor: number;
}

/**
 * Single-Source-of-Truth Daily Game XP Engine (Soft Taper — NEVER drops to 0!).
 * - Pure study rounds (dictation, spelling, mock exam, word match): ALWAYS 100% full XP!
 * - Action games (Adventure, Boss Arena, and all future games):
 *   1. Up to `dailyBudget` (default 450 XP/day): 100% full XP.
 *   2. Between `dailyBudget` and `dailyBudget * 2`: 40% XP (min +15 XP per round).
 *   3. Above `dailyBudget * 2`: 20% XP (min +10 XP per round) + 100% coins & rare pets!
 * Keeps kids motivated to keep playing & learning while protecting parent reward forecasts.
 */
export function applyUnifiedGameXpTaper(params: {
  rawXp: number;
  earnedTodayXp: number;
  dailyBudget?: number;
  isPureStudy?: boolean;
}): UnifiedGameXpTaperResult {
  const safeRaw = Math.max(0, Math.round(params.rawXp || 0));
  if (safeRaw === 0) return { finalXp: 0, tier: 'full', factor: 1 };
  if (params.isPureStudy) {
    return { finalXp: safeRaw, tier: 'pure_study', factor: 1 };
  }
  const budget = Math.max(100, Math.min(3000, Math.round(params.dailyBudget || DEFAULT_DAILY_GAME_XP_BUDGET)));
  const earned = Math.max(0, Math.round(params.earnedTodayXp || 0));

  if (earned < budget) {
    // Remaining full-rate headroom + tapered overflow if a single round crosses the threshold
    const fullPart = Math.min(safeRaw, budget - earned);
    const overflow = Math.max(0, safeRaw - fullPart);
    const finalXp = fullPart + Math.round(overflow * 0.4);
    return { finalXp: Math.max(15, finalXp), tier: 'full', factor: 1 };
  }
  if (earned < budget * 2) {
    const finalXp = Math.max(15, Math.round(safeRaw * 0.4));
    return { finalXp: Math.min(safeRaw, finalXp), tier: 'steady', factor: 0.4 };
  }
  const finalXp = Math.max(10, Math.round(safeRaw * 0.2));
  return { finalXp: Math.min(safeRaw, finalXp), tier: 'marathon', factor: 0.2 };
}

/**
 * Computes realistic Parent Goal Forecast based on child's actual recent XP pace,
 * parent's configured daily game XP budget, current progress, and optional target deadline.
 */
export function calculateParentGoalForecast(params: {
  goalXp: number;
  currentXp: number;
  deadlineYmd?: string;
  recentDailyXpSamples?: number[];
  streakDays?: number;
  upcomingExamCount?: number;
  dailyGameXpBudget?: number;
}): ParentGoalForecast {
  const goalXp = Math.max(20, Number(params.goalXp) || 200);
  const currentXp = Math.max(0, Number(params.currentXp) || 0);
  const remainingXp = Math.max(0, goalXp - currentXp);
  const configuredBudget = Math.max(100, Math.min(3000, Number(params.dailyGameXpBudget || DEFAULT_DAILY_GAME_XP_BUDGET)));
  // Realistic daily ceiling under Soft Taper: ~1.35x game budget + ~180 XP study/tasks
  const realisticDailyCeiling = Math.round(configuredBudget * 1.35 + 180);

  // Derive realistic daily XP pace from recent samples (clamped to realisticDailyCeiling so old outliers never skew forecast!)
  const validSamples = (params.recentDailyXpSamples || []).filter((n) => Number.isFinite(n) && n > 0);
  let avgDailyXp = Math.round(configuredBudget * 0.65);
  if (validSamples.length > 0) {
    const clampedSamples = validSamples.map((n) => Math.min(n, realisticDailyCeiling));
    const sum = clampedSamples.reduce((a, b) => a + b, 0);
    avgDailyXp = Math.max(80, Math.min(realisticDailyCeiling, Math.round(sum / Math.max(1, clampedSamples.length))));
  } else if ((params.streakDays || 0) >= 3) {
    avgDailyXp = Math.round(configuredBudget * 0.75);
  }

  let targetDays: number | null = null;
  if (params.deadlineYmd && /^\d{4}-\d{2}-\d{2}$/.test(params.deadlineYmd)) {
    const today = new Date();
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const [y, m, d] = params.deadlineYmd.split('-').map(Number);
    const targetMs = new Date(y, m - 1, d).getTime();
    targetDays = Math.max(1, Math.round((targetMs - startOfToday) / 86_400_000));
  }

  const horizonDays = targetDays || 14;
  const examBonusProjection = Math.min(3, params.upcomingExamCount || 0) * 350;
  const projectedDays = remainingXp === 0 ? 0 : Math.max(1, Math.ceil(remainingXp / avgDailyXp));

  const roundTo50 = (v: number) => Math.max(100, Math.round(v / 50) * 50);
  const baseHorizonTotal = horizonDays * avgDailyXp + examBonusProjection;
  const recommendedRelaxed = roundTo50(currentXp + baseHorizonTotal * 0.75);
  const recommendedBalanced = roundTo50(currentXp + baseHorizonTotal * 1.0);
  const recommendedChallenge = roundTo50(currentXp + baseHorizonTotal * 1.35);

  let realismStatus: GoalRealismStatus = 'balanced';
  let realismLabel = 'מאוזן בול 🎯';
  let realismColor = '#15803d';
  let realismBg = '#dcfce7';

  if (remainingXp === 0) {
    realismStatus = 'too_easy';
    realismLabel = 'היעד כבר הושג 🎉';
    realismColor = '#047857';
    realismBg = '#d1fae5';
  } else if (targetDays) {
    const ratio = projectedDays / targetDays;
    if (ratio < 0.55) {
      realismStatus = 'too_easy';
      realismLabel = 'קל מדי 🟢';
      realismColor = '#0369a1';
      realismBg = '#e0f2fe';
    } else if (ratio <= 1.2) {
      realismStatus = 'balanced';
      realismLabel = 'מאוזן בול 🎯';
      realismColor = '#15803d';
      realismBg = '#dcfce7';
    } else if (ratio <= 1.8) {
      realismStatus = 'challenging';
      realismLabel = 'מאתגר 🟠';
      realismColor = '#c2410c';
      realismBg = '#ffedd5';
    } else {
      realismStatus = 'unrealistic';
      realismLabel = 'גבוה מדי למועד 🔴';
      realismColor = '#b91c1c';
      realismBg = '#fee2e2';
    }
  } else {
    if (projectedDays <= 2) {
      realismStatus = 'too_easy';
      realismLabel = 'יושג מהר מאוד 🟢';
      realismColor = '#0369a1';
      realismBg = '#e0f2fe';
    } else if (projectedDays <= 21) {
      realismStatus = 'balanced';
      realismLabel = 'מאוזן בול 🎯';
      realismColor = '#15803d';
      realismBg = '#dcfce7';
    } else if (projectedDays <= 45) {
      realismStatus = 'challenging';
      realismLabel = 'מאתגר (טווח ארוך) 🟠';
      realismColor = '#c2410c';
      realismBg = '#ffedd5';
    } else {
      realismStatus = 'unrealistic';
      realismLabel = 'רחוק מדי (עלול לייאש) 🔴';
      realismColor = '#b91c1c';
      realismBg = '#fee2e2';
    }
  }

  return {
    avgDailyXp,
    remainingXp,
    projectedDays,
    targetDays,
    recommendedRelaxed,
    recommendedBalanced,
    recommendedChallenge,
    realismStatus,
    realismLabel,
    realismColor,
    realismBg,
  };
}
