'use client';

export const MAX_ITEM_LEVEL = 10;

/**
 * Exponential Roblox upgrade cost curve for Vehicles & Weapons (Lv.1 -> Lv.10).
 * Gives long-term endgame coin sink with Rainbow Aura unlocked at Lv.10!
 */
export function getItemUpgradeCost(baseUnlockCost: number, currentLevel: number): number {
  const safeLv = Math.max(1, Math.min(MAX_ITEM_LEVEL - 1, Math.floor(currentLevel || 1)));
  const anchor = Math.max(600, baseUnlockCost);
  const raw = anchor * 0.42 * Math.pow(1.48, safeLv - 1);
  return Math.max(500, Math.round(raw / 50) * 50);
}

export function getWeaponDamageAtLevel(baseDamage: number, level: number): number {
  const safeLv = Math.max(1, Math.min(MAX_ITEM_LEVEL, Math.floor(level || 1)));
  return Number((baseDamage + (safeLv - 1) * 0.5).toFixed(1));
}

export function getVehicleSpeedAtLevel(baseSpeed: number, level: number): number {
  const safeLv = Math.max(1, Math.min(MAX_ITEM_LEVEL, Math.floor(level || 1)));
  return Number((baseSpeed * (1 + (safeLv - 1) * 0.05)).toFixed(2));
}

export interface KidsDailyQuestDef {
  id: 'q_chests' | 'q_enemies' | 'q_pets';
  emoji: string;
  title: string;
  target: number;
  rewardXp: number;
  rewardCoins: number;
}

export const KIDS_DAILY_QUESTS: KidsDailyQuestDef[] = [
  {
    id: 'q_chests',
    emoji: '🎁',
    title: 'פתח 8 תיבות אוצר',
    target: 8,
    rewardXp: 20,
    rewardCoins: 1500,
  },
  {
    id: 'q_enemies',
    emoji: '⚔️',
    title: 'הבס 6 אויבים או בוסים',
    target: 6,
    rewardXp: 25,
    rewardCoins: 2500,
  },
  {
    id: 'q_pets',
    emoji: '🐾',
    title: 'הצל 4 גורים במפה',
    target: 4,
    rewardXp: 30,
    rewardCoins: 3500,
  },
];

export interface KidsDailyQuestsState {
  date: string; // YYYY-MM-DD
  progress: Record<string, number>;
  claimedIds: string[];
}

export function getLocalYmd(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function normalizeDailyQuestsState(
  saved?: KidsDailyQuestsState | null,
  todayYmd: string = getLocalYmd()
): KidsDailyQuestsState {
  if (saved && saved.date === todayYmd) {
    return {
      date: todayYmd,
      progress: { ...(saved.progress || {}) },
      claimedIds: Array.isArray(saved.claimedIds) ? [...saved.claimedIds] : [],
    };
  }
  return {
    date: todayYmd,
    progress: {},
    claimedIds: [],
  };
}

export function countClaimableDailyQuests(state: KidsDailyQuestsState): number {
  return KIDS_DAILY_QUESTS.filter((q) => {
    const cur = Number(state.progress[q.id] || 0);
    return cur >= q.target && !state.claimedIds.includes(q.id);
  }).length;
}
