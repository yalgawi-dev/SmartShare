'use client';

export type AdventureItemRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic' | 'secret';

export const ADVENTURE_RARITY_META: Record<
  AdventureItemRarity,
  { label: string; color: string; border: string; bg: string }
> = {
  common: { label: 'רגיל', color: '#cbd5e1', border: '#64748b', bg: 'rgba(100,116,139,0.22)' },
  rare: { label: 'נדיר 💎', color: '#7dd3fc', border: '#38bdf8', bg: 'rgba(56,189,248,0.2)' },
  epic: { label: 'אפי ⚡', color: '#e9d5ff', border: '#c084fc', bg: 'rgba(168,85,247,0.22)' },
  legendary: { label: 'אגדי 👑', color: '#fef08a', border: '#facc15', bg: 'rgba(250,204,21,0.22)' },
  mythic: { label: 'מיתי 🔥', color: '#fda4af', border: '#f43f5e', bg: 'linear-gradient(135deg, rgba(244,63,94,0.32), rgba(168,85,247,0.32))' },
  secret: { label: 'סודי 🌈', color: '#fdf4ff', border: '#f472b6', bg: 'linear-gradient(135deg, rgba(236,72,153,0.36), rgba(56,189,248,0.3), rgba(250,204,21,0.32))' },
};

export type AdventureVehicleId =
  | 'walk'
  | 'jeep'
  | 'heli'
  | 'convertible'
  | 'ufo'
  | 'dragon_mount'
  | 'quantum_jet';

export type AdventureWeaponId =
  | 'bolt_blade'
  | 'dragon_bow'
  | 'frost_cannon'
  | 'meteor_launcher'
  | 'galaxy_beam'
  | 'infinity_cannon';

export type AdventureUpgradeId =
  | 'nitro'
  | 'plasma_bumper'
  | 'diamond_shield'
  | 'fire_shield'
  | 'galaxy_shield'
  | 'auto_turret'
  | 'magnet'
  | 'triple_shot'
  | 'trail_rainbow'
  | 'trail_fire'
  | 'trail_lightning'
  | 'floating_crown';

export interface AdventureWeaponDef {
  id: AdventureWeaponId;
  name: string;
  emoji: string;
  rarity: AdventureItemRarity;
  damage: number;
  range: number;
  color: string;
  glow: string;
  unlockCostCoins: number;
}

export interface AdventureVehicleDef {
  id: AdventureVehicleId;
  name: string;
  emoji: string;
  rarity: AdventureItemRarity;
  imageUrl?: string;
  speedMultiplier: number;
  canFlyOverWater: boolean;
  unlockCostCoins: number;
}

export interface AdventureUpgradeDef {
  id: AdventureUpgradeId;
  name: string;
  emoji: string;
  rarity: AdventureItemRarity;
  description: string;
  costCoins: number;
}

export type AdventureEmoteId =
  | 'victory_dance'
  | 'super_charge'
  | 'rock_star'
  | 'ninja_flip'
  | 'royal_salute';

export interface AdventureEmoteDef {
  id: AdventureEmoteId;
  name: string;
  emoji: string;
  particles: string;
  cssAnimation: 'bounce' | 'spin' | 'shake' | 'pulse' | 'float';
}

export const ADVENTURE_EMOTES: AdventureEmoteDef[] = [
  { id: 'victory_dance', name: 'ריקוד ניצחון', emoji: '🕺', particles: '✨🎶🔥', cssAnimation: 'bounce' },
  { id: 'super_charge', name: 'טעינת סופר', emoji: '⚡', particles: '⚡💥🌟', cssAnimation: 'pulse' },
  { id: 'rock_star', name: 'כוכב רוק', emoji: '🎸', particles: '🎸🎵⚡', cssAnimation: 'shake' },
  { id: 'ninja_flip', name: 'סלטת נינג׳ה', emoji: '🤸', particles: '💨⭐🥷', cssAnimation: 'spin' },
  { id: 'royal_salute', name: 'הצדעה מלכותית', emoji: '👑', particles: '👑💎✨', cssAnimation: 'float' },
];

export interface AdventureStageDef {
  stage: number;
  difficultyLabel: string;
  difficultyColor: string;
  isChallengeStage?: boolean;
  timeLimitSeconds?: number;
  enemyDamageMultiplier: number;
  title: string;
  rescueTargetName: string;
  rescueEmoji: string;
  keysRequired: number;
  bossId: string;
  bossName: string;
  bossHp: number;
  bossImageUrl: string;
  bossX: number;
  bossY: number;
  portalX: number;
  portalY: number;
  rewardCoins: number;
  rewardXp: number;
  spawnX: number;
  spawnY: number;
}

export interface AdventureChest {
  id: string;
  x: number;
  y: number;
  rarity: 'common' | 'rare' | 'legendary';
  /** ~35% of chests are magic-locked (1 exam question unlocks 2x Loot!) */
  requiresQuizKey: boolean;
  /** True when this chest contains one of the golden Stage Keys! */
  hasStageKey: boolean;
  coinCostToOpen: number;
  rewardCoins: number;
  rewardAmmo: number;
  rewardFuel: number;
  opened: boolean;
}

export interface AdventureEnemy {
  id: string;
  kind: 'wolf' | 'snake' | 'king_boss';
  isStageBoss?: boolean;
  name: string;
  emoji: string;
  imageUrl?: string;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  rewardCoins: number;
  rewardXp: number;
  defeated: boolean;
  hitFlashUntil: number;
}

export interface AdventureLandmark {
  id: string;
  kind: 'house' | 'tree' | 'palm' | 'rock' | 'castle' | 'garage' | 'bush';
  x: number;
  y: number;
  size: number;
  label?: string;
}

export interface AdventureProjectile {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  damage: number;
  life: number;
}

export interface AdventureFloatingText {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

export interface AdventureRescuePet {
  id: string;
  name: string;
  emoji: string;
  x: number;
  y: number;
  /** 'keys' = freed on map once player has >= keysNeeded; 'boss' = freed once Stage Boss is defeated */
  unlockMode: 'keys' | 'boss';
  keysNeeded: number;
  rescued: boolean;
  followX: number;
  followY: number;
}

export interface AdventureAiPartner {
  enabled: boolean;
  name: string;
  heroId: string;
  imageUrl: string;
  x: number;
  y: number;
  bossDamage: number;
  enemiesHit: number;
}

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 1100;

export const ADVENTURE_WEAPONS: AdventureWeaponDef[] = [
  {
    id: 'bolt_blade',
    name: '⚡ להב הברק',
    emoji: '⚡',
    rarity: 'common',
    damage: 1,
    range: 250,
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.7)',
    unlockCostCoins: 0,
  },
  {
    id: 'dragon_bow',
    name: '🔥 קשת הדרקון',
    emoji: '🔥',
    rarity: 'rare',
    damage: 2,
    range: 320,
    color: '#fb923c',
    glow: 'rgba(251, 146, 60, 0.75)',
    unlockCostCoins: 800,
  },
  {
    id: 'frost_cannon',
    name: '❄️ תותח הקרח',
    emoji: '❄️',
    rarity: 'epic',
    damage: 3,
    range: 370,
    color: '#c084fc',
    glow: 'rgba(192, 132, 252, 0.8)',
    unlockCostCoins: 4500,
  },
  {
    id: 'meteor_launcher',
    name: '☄️ תותח מטאורים',
    emoji: '☄️',
    rarity: 'legendary',
    damage: 4,
    range: 420,
    color: '#f97316',
    glow: 'rgba(249, 115, 22, 0.85)',
    unlockCostCoins: 18000,
  },
  {
    id: 'galaxy_beam',
    name: '🌌 קרן גלקסיה',
    emoji: '🌌',
    rarity: 'mythic',
    damage: 5,
    range: 480,
    color: '#f43f5e',
    glow: 'rgba(244, 63, 94, 0.9)',
    unlockCostCoins: 65000,
  },
  {
    id: 'infinity_cannon',
    name: '🌈 תותח אינסוף קוסמי',
    emoji: '🌈',
    rarity: 'secret',
    damage: 7,
    range: 560,
    color: '#f472b6',
    glow: 'rgba(244, 114, 182, 0.95)',
    unlockCostCoins: 180000,
  },
];

export const ADVENTURE_VEHICLES: AdventureVehicleDef[] = [
  {
    id: 'walk',
    name: 'ריצה',
    emoji: '🏃',
    rarity: 'common',
    speedMultiplier: 1,
    canFlyOverWater: false,
    unlockCostCoins: 0,
  },
  {
    id: 'jeep',
    name: 'ג׳יפ שטח 4x4',
    emoji: '🚙',
    rarity: 'rare',
    imageUrl: '/kids-adventure/vehicle-jeep.jpg',
    speedMultiplier: 1.75,
    canFlyOverWater: false,
    unlockCostCoins: 650,
  },
  {
    id: 'heli',
    name: 'מסוק סייבר',
    emoji: '🚁',
    rarity: 'epic',
    speedMultiplier: 2.25,
    canFlyOverWater: true,
    unlockCostCoins: 3500,
  },
  {
    id: 'convertible',
    name: 'מכונית־על גג נפתח',
    emoji: '🏎️',
    rarity: 'epic',
    speedMultiplier: 2.55,
    canFlyOverWater: false,
    unlockCostCoins: 9500,
  },
  {
    id: 'ufo',
    name: 'חללית סייבר UFO',
    emoji: '🛸',
    rarity: 'legendary',
    speedMultiplier: 2.75,
    canFlyOverWater: true,
    unlockCostCoins: 28000,
  },
  {
    id: 'dragon_mount',
    name: 'דרקון רכיבה מעופף',
    emoji: '🐉',
    rarity: 'mythic',
    speedMultiplier: 3.0,
    canFlyOverWater: true,
    unlockCostCoins: 85000,
  },
  {
    id: 'quantum_jet',
    name: 'חללית קוונטום אינסופית',
    emoji: '⚡',
    rarity: 'secret',
    speedMultiplier: 3.4,
    canFlyOverWater: true,
    unlockCostCoins: 200000,
  },
];

export const ADVENTURE_UPGRADES: AdventureUpgradeDef[] = [
  {
    id: 'nitro',
    name: '🚀 טורבו ניטרו לרכב',
    emoji: '🚀',
    rarity: 'rare',
    description: 'שובל אש כחול מאחורי הרכב + 35% מהירות אקסטרה!',
    costCoins: 450,
  },
  {
    id: 'plasma_bumper',
    name: '🛡️ מגן פלזמה (3 מכות)',
    emoji: '🛡️',
    rarity: 'rare',
    description: 'הילה זוהרת שסופגת 3 מכות מאויבים בכל שלב בלי לאבד ❤️!',
    costCoins: 750,
  },
  {
    id: 'magnet',
    name: '🧲 מגנט אוצרות',
    emoji: '🧲',
    rarity: 'rare',
    description: 'שואב תיבות אוצר ממרחק ומכפיל מטבעות ×1.5!',
    costCoins: 1200,
  },
  {
    id: 'trail_rainbow',
    name: '🌈 שובל קשת בענן',
    emoji: '🌈',
    rarity: 'rare',
    description: 'שובל צבעוני זוהר נגרר מאחוריך בכל צעד ונסיעה!',
    costCoins: 1500,
  },
  {
    id: 'auto_turret',
    name: '🔫 תותח גג אוטומטי',
    emoji: '🔫',
    rarity: 'epic',
    description: 'הרכב יורה אוטומטית קרן לייזר על אויב קרוב בזמן הנסיעה!',
    costCoins: 4200,
  },
  {
    id: 'diamond_shield',
    name: '💎 מגן יהלום (5 מכות)',
    emoji: '💎',
    rarity: 'epic',
    description: 'שריון יהלום חזק שסופג 5 מכות מאויבים בכל שלב!',
    costCoins: 6000,
  },
  {
    id: 'triple_shot',
    name: '⚡ ירייה משולשת',
    emoji: '⚡',
    rarity: 'epic',
    description: 'יורה 3 כדורי קסם במניפה וממיס בוסים במהירות!',
    costCoins: 7500,
  },
  {
    id: 'trail_fire',
    name: '🔥 שובל להבות דרקון',
    emoji: '🔥',
    rarity: 'epic',
    description: 'שובל אש דרקון לוהט מאחורי הדמות והרכב!',
    costCoins: 9000,
  },
  {
    id: 'fire_shield',
    name: '🔥🛡️ מגן אש מחזיר נזק (6 מכות)',
    emoji: '🔥',
    rarity: 'legendary',
    description: 'סופג 6 מכות + שורף אויבים שנוגעים בך ומוריד להם חיים!',
    costCoins: 18000,
  },
  {
    id: 'trail_lightning',
    name: '⚡ שובל ברקים סגולים',
    emoji: '⚡',
    rarity: 'legendary',
    description: 'ברקים סגולים קופצים מאחוריך כמו אלוף רובלוקס!',
    costCoins: 24000,
  },
  {
    id: 'galaxy_shield',
    name: '🌌🛡️ מגן גלקסיה (8 מכות)',
    emoji: '🌌',
    rarity: 'mythic',
    description: 'המגן החזק במשחק — 8 מכות הגנה מלאה + הילה קוסמית!',
    costCoins: 55000,
  },
  {
    id: 'floating_crown',
    name: '👑 כתר זהב צף מעל הדמות',
    emoji: '👑',
    rarity: 'mythic',
    description: 'כתר מלכותי זהוב מרחף מעל הראש שלך שכל החברים רואים!',
    costCoins: 75000,
  },
];

const STAGE_THEMES = [
  {
    zoneTitle: 'יער הזאבים 🌲',
    rescueTargetName: 'גור הדרקון',
    rescueEmoji: '🐲',
    bossName: '🐺 מנהיג הזאבים',
    bossImageUrl: '/kids-arena/boss-shadow.jpg',
    bossX: 620,
    bossY: 360,
    portalX: 700,
    portalY: 220,
    spawnX: 200,
    spawnY: 220,
  },
  {
    zoneTitle: 'מדבר הנחשים 🏜️',
    rescueTargetName: 'קריסטל הכוח',
    rescueEmoji: '💎',
    bossName: '🐍 קיסר הנחשים',
    bossImageUrl: '/kids-arena/boss-glitch.jpg',
    bossX: 540,
    bossY: 840,
    portalX: 670,
    portalY: 720,
    spawnX: 200,
    spawnY: 680,
  },
  {
    zoneTitle: 'טירת מלך הבוסים 🌋',
    rescueTargetName: 'הכתר המלכותי',
    rescueEmoji: '👑',
    bossName: '👑 מלך הלבה',
    bossImageUrl: '/kids-arena/boss-lava.jpg',
    bossX: 1320,
    bossY: 880,
    portalX: 1430,
    portalY: 760,
    spawnX: 980,
    spawnY: 260,
  },
  {
    zoneTitle: 'מבצר הקרח ❄️',
    rescueTargetName: 'עוף החול',
    rescueEmoji: '🦅',
    bossName: '❄️ ענק הכפור',
    bossImageUrl: '/kids-arena/boss-frost.jpg',
    bossX: 1260,
    bossY: 320,
    portalX: 1410,
    portalY: 210,
    spawnX: 220,
    spawnY: 260,
  },
  {
    zoneTitle: 'עיר הרובוטים 🤖',
    rescueTargetName: 'כוכב הגלקסיה',
    rescueEmoji: '🌟',
    bossName: '🤖 טיטאן הסייבר',
    bossImageUrl: '/kids-arena/boss-mech.jpg',
    bossX: 1290,
    bossY: 820,
    portalX: 1440,
    portalY: 660,
    spawnX: 880,
    spawnY: 220,
  },
  {
    zoneTitle: 'איי האלמוגים • אוקיינוס 🌊',
    rescueTargetName: 'דולפין האלמוגים',
    rescueEmoji: '🐬',
    bossName: '🦈 מלך הכרישים',
    bossImageUrl: '/kids-arena/boss-frost.jpg',
    bossX: 1260,
    bossY: 780,
    portalX: 1420,
    portalY: 640,
    spawnX: 240,
    spawnY: 260,
  },
];

export interface RescueCountryMeta {
  biomeIndex: number; // 1..6
  emoji: string;
  flag: string;
  country: string;
  shortName: string;
  mission: string;
  isWaterWorld: boolean;
}

/** Single Source of Truth for the 6 global rescue countries (DRY: shared by Lobby Globe & 3D World). */
export function getRescueCountryMeta(stageNum: number): RescueCountryMeta {
  const idx = ((Math.max(1, Math.floor(stageNum || 1)) - 1) % 6);
  switch (idx) {
    case 0:
      return {
        biomeIndex: 1,
        emoji: '🌲',
        flag: '🇧🇷',
        country: 'יער האמזונס • ברזיל',
        shortName: 'אמזונס',
        mission: 'הצל את חיות היער שנשבו!',
        isWaterWorld: false,
      };
    case 1:
      return {
        biomeIndex: 2,
        emoji: '🏜️',
        flag: '🇪🇬',
        country: 'מדבר הפירמידות • מצרים',
        shortName: 'מצרים',
        mission: 'חלץ את חיות המדבר!',
        isWaterWorld: false,
      };
    case 2:
      return {
        biomeIndex: 3,
        emoji: '❄️',
        flag: '🇮🇸',
        country: 'פסגות הקוטב • איסלנד',
        shortName: 'איסלנד',
        mission: 'שחרר את חיות השלג!',
        isWaterWorld: false,
      };
    case 3:
      return {
        biomeIndex: 4,
        emoji: '🌋',
        flag: '🇯🇵',
        country: 'אי הדרקון • יפן',
        shortName: 'יפן',
        mission: 'הצל את גורי הדרקון!',
        isWaterWorld: false,
      };
    case 4:
      return {
        biomeIndex: 5,
        emoji: '🌌',
        flag: '🚀',
        country: 'עיר הכוכבים • חלל',
        shortName: 'כוכבים',
        mission: 'חלץ את חיות הכוכבים!',
        isWaterWorld: false,
      };
    default:
      return {
        biomeIndex: 6,
        emoji: '🌊',
        flag: '🏝️',
        country: 'איי האלמוגים • אוקיינוס',
        shortName: 'איי הים',
        mission: 'הפלג בסירת מרוץ והצל את חיות הים!',
        isWaterWorld: true,
      };
  }
}

export interface SavedAdventureSession {
  stage: number;
  x: number;
  y: number;
  roomId: string | null;
  roomMode: 'coop' | 'pvp' | 'race' | null;
  savedAt: number;
}

const LAST_SESSION_KEY = 'smartshare_last_adventure_session_v1';

export function saveLastAdventureSession(session: Omit<SavedAdventureSession, 'savedAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: SavedAdventureSession = { ...session, savedAt: Date.now() };
    window.localStorage.setItem(LAST_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function loadLastAdventureSession(maxAgeMs = 2 * 60 * 60 * 1000): SavedAdventureSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedAdventureSession;
    if (!parsed || typeof parsed.stage !== 'number' || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > maxAgeMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearLastAdventureSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LAST_SESSION_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Infinite Roblox-style Stage & Difficulty Scaling Engine!
 * Supports Stage 1, 2, 3, 4, 5... infinitely with escalating Boss HP, extra enemies,
 * difficulty tiers (`רגיל` -> `מתקדם 🔥` -> `אגדי ⚡` -> `מאסטר 👑`), and richer rewards!
 */
export function getStageDef(stageNum: number): AdventureStageDef {
  const safeStage = Math.max(1, Math.floor(stageNum || 1));
  const theme = STAGE_THEMES[(safeStage - 1) % STAGE_THEMES.length];
  const isChallengeStage = safeStage % 5 === 0;
  const tier = Math.floor((safeStage - 1) / 5);

  let difficultyLabel = 'רמה רגילה 🌲';
  let difficultyColor = '#4ade80';
  if (isChallengeStage) {
    difficultyLabel = tier === 0 ? '💀 אתגר אגדי (קשה מאוד!)' : `💀 אתגר אגדי ×${tier + 1}`;
    difficultyColor = '#f43f5e';
  } else if (safeStage === 2) {
    difficultyLabel = 'רמה בינונית 🏜️';
    difficultyColor = '#facc15';
  } else if (safeStage === 3) {
    difficultyLabel = 'רמה קשה 🔥';
    difficultyColor = '#fb923c';
  } else if (safeStage === 4) {
    difficultyLabel = 'רמת מומחים ⚡';
    difficultyColor = '#c084fc';
  } else if (safeStage > 5) {
    difficultyLabel = `רמת מאסטר 👑 (${safeStage})`;
    difficultyColor = '#f59e0b';
  }

  const keysRequired = isChallengeStage ? 5 : Math.min(5, 3 + Math.floor((safeStage - 1) / 2));
  const bossHp = isChallengeStage
    ? 22 + safeStage * 3
    : 5 + safeStage * 3 + tier * 5;
  const rewardCoins = isChallengeStage ? 220 + safeStage * 24 : 55 + safeStage * 16;
  // Balanced action XP (no hard daily cap!): steady base XP + huge bonus when cracking exam questions
  // inside the stage (+18 XP each) or playing with ⚡ ×2.5 Supercharged XP from word practice!
  const rewardXp = isChallengeStage
    ? Math.min(65, 38 + Math.round(safeStage * 2.5))
    : Math.min(45, 24 + Math.round(safeStage * 2));

  return {
    stage: safeStage,
    difficultyLabel,
    difficultyColor,
    isChallengeStage,
    timeLimitSeconds: isChallengeStage ? 180 : undefined,
    enemyDamageMultiplier: isChallengeStage ? 2 : 1,
    title: isChallengeStage
      ? `שלב ${safeStage}: 💀 פרק האתגר — ${theme.zoneTitle}`
      : `שלב ${safeStage}: ${theme.zoneTitle}`,
    rescueTargetName: isChallengeStage ? `${theme.rescueTargetName} האגדי` : theme.rescueTargetName,
    rescueEmoji: theme.rescueEmoji,
    keysRequired,
    bossId: `boss_stage_${safeStage}`,
    bossName: isChallengeStage ? `💀 ${theme.bossName} (אולטרה)` : theme.bossName,
    bossHp,
    bossImageUrl: theme.bossImageUrl,
    bossX: theme.bossX,
    bossY: theme.bossY,
    portalX: theme.portalX,
    portalY: theme.portalY,
    rewardCoins,
    rewardXp,
    spawnX: theme.spawnX,
    spawnY: theme.spawnY,
  };
}

export const ADVENTURE_STAGES: AdventureStageDef[] = [1, 2, 3, 4, 5].map((n) => getStageDef(n));

export function getZoneNameAt(x: number, y: number): { name: string; color: string } {
  if (x < 800 && y < 560) return { name: '🌲 יער הזאבים', color: '#4ade80' };
  if (x >= 800 && y < 560) return { name: '🏙️ עיר הרכבים', color: '#60a5fa' };
  if (x < 800 && y >= 560) return { name: '🏜️ מדבר הנחשים', color: '#fbbf24' };
  return { name: '🌋 הר מלך הבוסים', color: '#f87171' };
}

export function isBlockedByRiver(x: number, y: number, canFly: boolean): boolean {
  if (canFly) return false;
  if (y > 560 && x > 775 && x < 845) {
    const onBridge = y >= 740 && y <= 830;
    return !onBridge;
  }
  return false;
}

const RESCUE_PET_POOL: Array<{ name: string; emoji: string }> = [
  { name: 'גור דרקון', emoji: '🐲' },
  { name: 'שועל אש', emoji: '🦊' },
  { name: 'ינשוף קסום', emoji: '🦉' },
  { name: 'חד־קרן', emoji: '🦄' },
  { name: 'פנדה נינג׳ה', emoji: '🐼' },
  { name: 'עוף חול', emoji: '🦅' },
  { name: 'זאב קרח', emoji: '🐺' },
];

const RESCUE_CAGE_SLOTS: Array<{ x: number; y: number }> = [
  { x: 350, y: 390 },
  { x: 1080, y: 370 },
  { x: 430, y: 890 },
  { x: 1260, y: 460 },
];

export function createAdventureWorldForStage(stageNum: number): {
  stageDef: AdventureStageDef;
  chests: AdventureChest[];
  enemies: AdventureEnemy[];
  landmarks: AdventureLandmark[];
  rescuePets: AdventureRescuePet[];
} {
  const stageDef = getStageDef(stageNum);

  const landmarks: AdventureLandmark[] = [
    { id: 'h1', kind: 'house', x: 210, y: 150, size: 52, label: 'בית היער' },
    { id: 'h2', kind: 'house', x: 520, y: 180, size: 48 },
    { id: 't1', kind: 'tree', x: 120, y: 310, size: 34 },
    { id: 't2', kind: 'tree', x: 350, y: 120, size: 38 },
    { id: 't3', kind: 'tree', x: 640, y: 130, size: 36 },
    { id: 't4', kind: 'tree', x: 430, y: 430, size: 34 },
    { id: 'g1', kind: 'garage', x: 1020, y: 170, size: 58, label: 'מוסך שדרוגים' },
    { id: 'h3', kind: 'house', x: 1320, y: 180, size: 54, label: 'מגדל הסייבר' },
    { id: 'h4', kind: 'house', x: 1200, y: 400, size: 50 },
    { id: 'p1', kind: 'palm', x: 180, y: 720, size: 38 },
    { id: 'p2', kind: 'palm', x: 520, y: 690, size: 38 },
    { id: 'r1', kind: 'rock', x: 340, y: 920, size: 34 },
    { id: 'p3', kind: 'palm', x: 630, y: 940, size: 36 },
    { id: 'c1', kind: 'castle', x: 1380, y: 820, size: 78, label: 'טירת מלך הבוסים' },
    { id: 'r2', kind: 'rock', x: 1040, y: 700, size: 36 },
    { id: 'r3', kind: 'rock', x: 1120, y: 960, size: 38 },
    // 🌿 Brawl Stars Tactical Stealth Bushes (hide from chasing enemies!)
    { id: 'b1', kind: 'bush', x: 260, y: 240, size: 46 },
    { id: 'b2', kind: 'bush', x: 560, y: 310, size: 50 },
    { id: 'b3', kind: 'bush', x: 340, y: 470, size: 48 },
    { id: 'b4', kind: 'bush', x: 960, y: 370, size: 48 },
    { id: 'b5', kind: 'bush', x: 1340, y: 340, size: 46 },
    { id: 'b6', kind: 'bush', x: 250, y: 810, size: 50 },
    { id: 'b7', kind: 'bush', x: 560, y: 820, size: 48 },
    { id: 'b8', kind: 'bush', x: 950, y: 830, size: 50 },
    { id: 'b9', kind: 'bush', x: 1210, y: 730, size: 46 },
    // Extra tactical 2.5D trees & cover rocks
    { id: 't5', kind: 'tree', x: 240, y: 410, size: 36 },
    { id: 't6', kind: 'tree', x: 670, y: 380, size: 36 },
    { id: 'r4', kind: 'rock', x: 920, y: 200, size: 34 },
  ];

  // Guarantee at least `keysRequired` chests carry a golden Stage Key!
  const baseChests: AdventureChest[] = [
    { id: 'ch1', x: 310, y: 270, rarity: 'common', requiresQuizKey: false, hasStageKey: true, coinCostToOpen: 0, rewardCoins: 20, rewardAmmo: 3, rewardFuel: 20, opened: false },
    { id: 'ch2', x: 500, y: 310, rarity: 'rare', requiresQuizKey: true, hasStageKey: true, coinCostToOpen: 10, rewardCoins: 35, rewardAmmo: 5, rewardFuel: 30, opened: false },
    { id: 'ch3', x: 390, y: 460, rarity: 'common', requiresQuizKey: false, hasStageKey: true, coinCostToOpen: 0, rewardCoins: 22, rewardAmmo: 3, rewardFuel: 25, opened: false },
    { id: 'ch4', x: 960, y: 310, rarity: 'common', requiresQuizKey: false, hasStageKey: stageDef.keysRequired >= 4, coinCostToOpen: 0, rewardCoins: 25, rewardAmmo: 3, rewardFuel: 30, opened: false },
    { id: 'ch5', x: 250, y: 820, rarity: 'rare', requiresQuizKey: true, hasStageKey: stageDef.keysRequired >= 4, coinCostToOpen: 12, rewardCoins: 38, rewardAmmo: 4, rewardFuel: 30, opened: false },
    { id: 'ch6', x: 1380, y: 340, rarity: 'legendary', requiresQuizKey: true, hasStageKey: stageDef.keysRequired >= 5, coinCostToOpen: 15, rewardCoins: 55, rewardAmmo: 5, rewardFuel: 45, opened: false },
    { id: 'ch7', x: 1100, y: 810, rarity: 'legendary', requiresQuizKey: true, hasStageKey: stageDef.keysRequired >= 5, coinCostToOpen: 15, rewardCoins: 60, rewardAmmo: 5, rewardFuel: 50, opened: false },
  ];

  const enemies: AdventureEnemy[] = [
    {
      id: 'e_patrol_1',
      kind: 'wolf',
      name: 'זאב סיור',
      emoji: '🐺',
      imageUrl: '/kids-arena/boss-frost.jpg',
      x: 410,
      y: 240,
      homeX: 410,
      homeY: 240,
      hp: 2 + stageNum,
      maxHp: 2 + stageNum,
      speed: 1.1 + stageNum * 0.12,
      radius: 24,
      rewardCoins: 30,
      rewardXp: 3,
      defeated: false,
      hitFlashUntil: 0,
    },
    {
      id: 'e_patrol_2',
      kind: 'snake',
      name: 'נחש ארס',
      emoji: '🐍',
      imageUrl: '/kids-arena/boss-glitch.jpg',
      x: 360,
      y: 780,
      homeX: 360,
      homeY: 780,
      hp: 3 + stageNum,
      maxHp: 3 + stageNum,
      speed: 1.15 + stageNum * 0.12,
      radius: 25,
      rewardCoins: 35,
      rewardXp: 3,
      defeated: false,
      hitFlashUntil: 0,
    },
    {
      id: 'e_patrol_3',
      kind: 'wolf',
      name: 'רובוט שמירה',
      emoji: '🤖',
      imageUrl: '/kids-arena/boss-mech.jpg',
      x: 1180,
      y: 280,
      homeX: 1180,
      homeY: 280,
      hp: 3 + stageNum,
      maxHp: 3 + stageNum,
      speed: 1.2 + stageNum * 0.12,
      radius: 25,
      rewardCoins: 40,
      rewardXp: 4,
      defeated: false,
      hitFlashUntil: 0,
    },
    // Stage Boss guarding the rescue target!
    {
      id: stageDef.bossId,
      kind: 'king_boss',
      isStageBoss: true,
      name: stageDef.bossName,
      emoji: '👑',
      imageUrl: stageDef.bossImageUrl,
      x: stageDef.bossX,
      y: stageDef.bossY,
      homeX: stageDef.bossX,
      homeY: stageDef.bossY,
      hp: stageDef.bossHp,
      maxHp: stageDef.bossHp,
      speed: 1.25 + stageNum * 0.1,
      radius: 35,
      rewardCoins: Math.max(35, Math.round(stageDef.rewardCoins * 0.65)),
      rewardXp: Math.min(20, Math.max(10, Math.round(stageDef.rewardXp * 0.4))),
      defeated: false,
      hitFlashUntil: 0,
    },
  ];

  // In Nightmare Challenge Stages (Stage 5, 10, 15...), spawn 2 Elite Mini-Boss Guards!
  if (stageDef.isChallengeStage) {
    enemies.push(
      {
        id: `elite_guard_1_${stageNum}`,
        kind: 'king_boss',
        name: '💀 שומר הצללים (עילית)',
        emoji: '💀',
        imageUrl: '/kids-arena/boss-shadow.jpg',
        x: 680,
        y: 440,
        homeX: 680,
        homeY: 440,
        hp: 8 + stageNum,
        maxHp: 8 + stageNum,
        speed: 1.75,
        radius: 28,
        rewardCoins: 45,
        rewardXp: 12,
        defeated: false,
        hitFlashUntil: 0,
      },
      {
        id: `elite_guard_2_${stageNum}`,
        kind: 'king_boss',
        name: '🔥 סגן הלבה (עילית)',
        emoji: '🔥',
        imageUrl: '/kids-arena/boss-lava.jpg',
        x: 1120,
        y: 740,
        homeX: 1120,
        homeY: 740,
        hp: 8 + stageNum,
        maxHp: 8 + stageNum,
        speed: 1.8,
        radius: 28,
        rewardCoins: 45,
        rewardXp: 12,
        defeated: false,
        hitFlashUntil: 0,
      }
    );
  }

  // Build 3 to 5 multi-rescue pets per stage (Roblox Silhouette Collection + Pet Follow!)
  const totalPets = stageNum <= 2 ? 3 : stageNum <= 5 ? 4 : 5;
  const mapCageCount = totalPets - 1;
  const rescuePets: AdventureRescuePet[] = [];

  for (let i = 0; i < mapCageCount; i++) {
    const petMeta = RESCUE_PET_POOL[(stageNum - 1 + i) % RESCUE_PET_POOL.length];
    const slot = RESCUE_CAGE_SLOTS[i % RESCUE_CAGE_SLOTS.length];
    rescuePets.push({
      id: `pet_${stageNum}_${i}`,
      name: petMeta.name,
      emoji: petMeta.emoji,
      x: slot.x,
      y: slot.y,
      unlockMode: 'keys',
      keysNeeded: Math.min(stageDef.keysRequired, i + 1),
      rescued: false,
      followX: slot.x,
      followY: slot.y,
    });
  }

  // Final Legendary Pet is locked at the Boss / Portal until Stage Boss is defeated!
  rescuePets.push({
    id: `pet_${stageNum}_boss`,
    name: stageDef.rescueTargetName,
    emoji: stageDef.rescueEmoji,
    x: stageDef.portalX,
    y: stageDef.portalY,
    unlockMode: 'boss',
    keysNeeded: stageDef.keysRequired,
    rescued: false,
    followX: stageDef.portalX,
    followY: stageDef.portalY,
  });

  return { stageDef, chests: baseChests, enemies, landmarks, rescuePets };
}
