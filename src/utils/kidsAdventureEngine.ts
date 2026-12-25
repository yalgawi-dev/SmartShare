'use client';

export type AdventureVehicleId = 'walk' | 'jeep' | 'heli';

export type AdventureWeaponId = 'bolt_blade' | 'dragon_bow' | 'frost_cannon';

export type AdventureUpgradeId =
  | 'nitro'
  | 'plasma_bumper'
  | 'auto_turret'
  | 'magnet'
  | 'triple_shot';

export interface AdventureWeaponDef {
  id: AdventureWeaponId;
  name: string;
  emoji: string;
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
  imageUrl?: string;
  speedMultiplier: number;
  canFlyOverWater: boolean;
  unlockCostCoins: number;
}

export interface AdventureUpgradeDef {
  id: AdventureUpgradeId;
  name: string;
  emoji: string;
  description: string;
  costCoins: number;
}

export interface AdventureStageDef {
  stage: number;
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
  kind: 'house' | 'tree' | 'palm' | 'rock' | 'castle' | 'garage';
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

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 1100;

export const ADVENTURE_WEAPONS: AdventureWeaponDef[] = [
  {
    id: 'bolt_blade',
    name: '⚡ להב הברק',
    emoji: '⚡',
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
    damage: 2,
    range: 320,
    color: '#fb923c',
    glow: 'rgba(251, 146, 60, 0.75)',
    unlockCostCoins: 45,
  },
  {
    id: 'frost_cannon',
    name: '❄️ תותח הקרח',
    emoji: '❄️',
    damage: 3,
    range: 370,
    color: '#c084fc',
    glow: 'rgba(192, 132, 252, 0.8)',
    unlockCostCoins: 90,
  },
];

export const ADVENTURE_VEHICLES: AdventureVehicleDef[] = [
  {
    id: 'walk',
    name: 'ריצה',
    emoji: '🏃',
    speedMultiplier: 1,
    canFlyOverWater: false,
    unlockCostCoins: 0,
  },
  {
    id: 'jeep',
    name: 'ג׳יפ שטח 4x4',
    emoji: '🚙',
    imageUrl: '/kids-adventure/vehicle-jeep.jpg',
    speedMultiplier: 1.75,
    canFlyOverWater: false,
    unlockCostCoins: 35,
  },
  {
    id: 'heli',
    name: 'מסוק סייבר',
    emoji: '🚁',
    speedMultiplier: 2.25,
    canFlyOverWater: true,
    unlockCostCoins: 75,
  },
];

export const ADVENTURE_UPGRADES: AdventureUpgradeDef[] = [
  {
    id: 'nitro',
    name: '🚀 טורבו ניטרו לרכב',
    emoji: '🚀',
    description: 'שובל אש כחול מאחורי הג׳יפ/מסוק + 35% מהירות אקסטרה!',
    costCoins: 25,
  },
  {
    id: 'plasma_bumper',
    name: '🛡️ פגוש מגן פלזמה',
    emoji: '🛡️',
    description: 'הילה זוהרת שסופגת 3 מכות מאויבים בכל שלב בלי לאבד ❤️!',
    costCoins: 30,
  },
  {
    id: 'magnet',
    name: '🧲 מגנט אוצרות',
    emoji: '🧲',
    description: 'שואב תיבות אוצר ממרחק ומכפיל מטבעות ×1.5!',
    costCoins: 35,
  },
  {
    id: 'auto_turret',
    name: '🔫 תותח גג אוטומטי',
    emoji: '🔫',
    description: 'הג׳יפ/מסוק יורה אוטומטית קרן לייזר על אויב קרוב בזמן הנסיעה!',
    costCoins: 50,
  },
  {
    id: 'triple_shot',
    name: '⚡ ירייה משולשת',
    emoji: '⚡',
    description: 'יורה 3 כדורי קסם במניפה וממיס בוסים במהירות!',
    costCoins: 60,
  },
];

export const ADVENTURE_STAGES: AdventureStageDef[] = [
  {
    stage: 1,
    title: 'שלב 1: יער הזאבים 🌲',
    rescueTargetName: 'גור הדרקון',
    rescueEmoji: '🐲',
    keysRequired: 3,
    bossId: 'boss_stage_1',
    bossName: '🐺 מנהיג הזאבים',
    bossHp: 6,
    bossImageUrl: '/kids-arena/boss-shadow.jpg',
    bossX: 620,
    bossY: 360,
    portalX: 700,
    portalY: 220,
    rewardCoins: 40,
    rewardXp: 30,
    spawnX: 200,
    spawnY: 220,
  },
  {
    stage: 2,
    title: 'שלב 2: מדבר הנחשים 🏜️',
    rescueTargetName: 'קריסטל הכוח',
    rescueEmoji: '💎',
    keysRequired: 4,
    bossId: 'boss_stage_2',
    bossName: '🐍 קיסר הנחשים',
    bossHp: 9,
    bossImageUrl: '/kids-arena/boss-glitch.jpg',
    bossX: 540,
    bossY: 840,
    portalX: 670,
    portalY: 720,
    rewardCoins: 55,
    rewardXp: 40,
    spawnX: 200,
    spawnY: 680,
  },
  {
    stage: 3,
    title: 'שלב 3: טירת מלך הבוסים 🌋',
    rescueTargetName: 'הכתר המלכותי',
    rescueEmoji: '👑',
    keysRequired: 5,
    bossId: 'boss_stage_3',
    bossName: '👑 מלך הלבה',
    bossHp: 14,
    bossImageUrl: '/kids-arena/boss-lava.jpg',
    bossX: 1320,
    bossY: 880,
    portalX: 1430,
    portalY: 760,
    rewardCoins: 85,
    rewardXp: 55,
    spawnX: 980,
    spawnY: 260,
  },
];

export function getStageDef(stageNum: number): AdventureStageDef {
  return ADVENTURE_STAGES.find((s) => s.stage === stageNum) || ADVENTURE_STAGES[0];
}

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

export function createAdventureWorldForStage(stageNum: number): {
  stageDef: AdventureStageDef;
  chests: AdventureChest[];
  enemies: AdventureEnemy[];
  landmarks: AdventureLandmark[];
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
  ];

  // Stage-focused key chests + bonus treasure chests across the world
  const baseChests: AdventureChest[] = [
    { id: 'ch1', x: 310, y: 270, rarity: 'common', requiresQuizKey: false, hasStageKey: true, coinCostToOpen: 0, rewardCoins: 20, rewardAmmo: 3, rewardFuel: 20, opened: false },
    { id: 'ch2', x: 500, y: 310, rarity: 'rare', requiresQuizKey: true, hasStageKey: true, coinCostToOpen: 10, rewardCoins: 35, rewardAmmo: 5, rewardFuel: 30, opened: false },
    { id: 'ch3', x: 390, y: 460, rarity: 'common', requiresQuizKey: false, hasStageKey: true, coinCostToOpen: 0, rewardCoins: 22, rewardAmmo: 3, rewardFuel: 25, opened: false },
    { id: 'ch4', x: 960, y: 310, rarity: 'common', requiresQuizKey: false, hasStageKey: stageNum >= 2, coinCostToOpen: 0, rewardCoins: 25, rewardAmmo: 3, rewardFuel: 30, opened: false },
    { id: 'ch5', x: 250, y: 820, rarity: 'rare', requiresQuizKey: true, hasStageKey: stageNum >= 2, coinCostToOpen: 12, rewardCoins: 38, rewardAmmo: 4, rewardFuel: 30, opened: false },
    { id: 'ch6', x: 1380, y: 340, rarity: 'legendary', requiresQuizKey: true, hasStageKey: stageNum >= 3, coinCostToOpen: 15, rewardCoins: 55, rewardAmmo: 5, rewardFuel: 45, opened: false },
    { id: 'ch7', x: 1100, y: 810, rarity: 'legendary', requiresQuizKey: true, hasStageKey: stageNum >= 3, coinCostToOpen: 15, rewardCoins: 60, rewardAmmo: 5, rewardFuel: 50, opened: false },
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
      rewardCoins: 20,
      rewardXp: 10,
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
      rewardCoins: 25,
      rewardXp: 12,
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
      rewardCoins: 28,
      rewardXp: 14,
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
      rewardCoins: stageDef.rewardCoins,
      rewardXp: stageDef.rewardXp,
      defeated: false,
      hitFlashUntil: 0,
    },
  ];

  return { stageDef, chests: baseChests, enemies, landmarks };
}
