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

export const KIDS_SUPERCHARGE_DURATION_MS = 10 * 60 * 1000; // 10 minutes (calibrated to real kid burst sessions)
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

/**
 * Computes realistic Parent Goal Forecast based on child's actual recent XP pace,
 * current progress, and optional target deadline.
 */
export function calculateParentGoalForecast(params: {
  goalXp: number;
  currentXp: number;
  deadlineYmd?: string;
  recentDailyXpSamples?: number[];
  streakDays?: number;
  upcomingExamCount?: number;
}): ParentGoalForecast {
  const goalXp = Math.max(20, Number(params.goalXp) || 200);
  const currentXp = Math.max(0, Number(params.currentXp) || 0);
  const remainingXp = Math.max(0, goalXp - currentXp);

  // Derive realistic daily XP pace from recent samples (fallback ~220 XP/day under balanced economy)
  const validSamples = (params.recentDailyXpSamples || []).filter((n) => Number.isFinite(n) && n > 0);
  let avgDailyXp = 220;
  if (validSamples.length > 0) {
    const sum = validSamples.reduce((a, b) => a + b, 0);
    avgDailyXp = Math.max(80, Math.min(1200, Math.round(sum / Math.max(1, validSamples.length))));
  } else if ((params.streakDays || 0) >= 3) {
    avgDailyXp = 260;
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
