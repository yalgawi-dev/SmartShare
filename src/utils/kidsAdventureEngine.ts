'use client';

export type AdventureVehicleId = 'walk' | 'jeep' | 'heli';

export type AdventureWeaponId = 'bolt_blade' | 'dragon_bow' | 'frost_cannon';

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

export interface AdventureChest {
  id: string;
  x: number;
  y: number;
  rarity: 'common' | 'rare' | 'legendary';
  /** ~35% of chests are magic-locked (1 exam question unlocks 2x Loot!) */
  requiresQuizKey: boolean;
  coinCostToOpen: number;
  rewardCoins: number;
  rewardAmmo: number;
  rewardFuel: number;
  opened: boolean;
}

export interface AdventureEnemy {
  id: string;
  kind: 'wolf' | 'snake' | 'king_boss';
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
    range: 240,
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.7)',
    unlockCostCoins: 0,
  },
  {
    id: 'dragon_bow',
    name: '🔥 קשת הדרקון',
    emoji: '🔥',
    damage: 2,
    range: 310,
    color: '#fb923c',
    glow: 'rgba(251, 146, 60, 0.75)',
    unlockCostCoins: 45,
  },
  {
    id: 'frost_cannon',
    name: '❄️ תותח הקרח',
    emoji: '❄️',
    damage: 3,
    range: 360,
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

export function getZoneNameAt(x: number, y: number): { name: string; color: string } {
  if (x < 800 && y < 560) return { name: '🌲 יער הזאבים', color: '#4ade80' };
  if (x >= 800 && y < 560) return { name: '🏙️ עיר הרכבים', color: '#60a5fa' };
  if (x < 800 && y >= 560) return { name: '🏜️ מדבר הנחשים', color: '#fbbf24' };
  return { name: '🌋 הר מלך הבוסים', color: '#f87171' };
}

/**
 * River barrier separating the Volcano King's island from the rest of the map,
 * with a wooden bridge at y ~ 760..840 (or fly straight over it with the Helicopter!).
 */
export function isBlockedByRiver(x: number, y: number, canFly: boolean): boolean {
  if (canFly) return false;
  // Vertical river channel around x = 785..835 in the southern half (y > 560), bridge at y 740..830
  if (y > 560 && x > 775 && x < 845) {
    const onBridge = y >= 740 && y <= 830;
    return !onBridge;
  }
  return false;
}

export function createInitialAdventureWorld(): {
  chests: AdventureChest[];
  enemies: AdventureEnemy[];
  landmarks: AdventureLandmark[];
} {
  const landmarks: AdventureLandmark[] = [
    // Forest houses & trees
    { id: 'h1', kind: 'house', x: 210, y: 170, size: 52, label: 'בית היער' },
    { id: 'h2', kind: 'house', x: 520, y: 220, size: 48 },
    { id: 't1', kind: 'tree', x: 120, y: 310, size: 34 },
    { id: 't2', kind: 'tree', x: 350, y: 120, size: 38 },
    { id: 't3', kind: 'tree', x: 640, y: 140, size: 36 },
    { id: 't4', kind: 'tree', x: 430, y: 410, size: 34 },
    // City buildings & garage
    { id: 'g1', kind: 'garage', x: 1020, y: 180, size: 58, label: 'מוסך רכבים' },
    { id: 'h3', kind: 'house', x: 1320, y: 190, size: 54, label: 'מגדל הסייבר' },
    { id: 'h4', kind: 'house', x: 1200, y: 390, size: 50 },
    // Desert palms & rocks
    { id: 'p1', kind: 'palm', x: 180, y: 720, size: 38 },
    { id: 'p2', kind: 'palm', x: 520, y: 690, size: 38 },
    { id: 'r1', kind: 'rock', x: 340, y: 920, size: 34 },
    { id: 'p3', kind: 'palm', x: 630, y: 930, size: 36 },
    // Volcano Boss Castle
    { id: 'c1', kind: 'castle', x: 1360, y: 820, size: 78, label: 'טירת מלך הבוסים' },
    { id: 'r2', kind: 'rock', x: 1040, y: 700, size: 36 },
    { id: 'r3', kind: 'rock', x: 1120, y: 960, size: 38 },
  ];

  const chests: AdventureChest[] = [
    { id: 'ch1', x: 310, y: 260, rarity: 'common', requiresQuizKey: false, coinCostToOpen: 0, rewardCoins: 20, rewardAmmo: 3, rewardFuel: 15, opened: false },
    { id: 'ch2', x: 630, y: 360, rarity: 'rare', requiresQuizKey: true, coinCostToOpen: 10, rewardCoins: 35, rewardAmmo: 5, rewardFuel: 25, opened: false },
    { id: 'ch3', x: 960, y: 310, rarity: 'common', requiresQuizKey: false, coinCostToOpen: 0, rewardCoins: 25, rewardAmmo: 2, rewardFuel: 30, opened: false },
    { id: 'ch4', x: 1410, y: 330, rarity: 'legendary', requiresQuizKey: true, coinCostToOpen: 15, rewardCoins: 55, rewardAmmo: 5, rewardFuel: 40, opened: false },
    { id: 'ch5', x: 250, y: 840, rarity: 'common', requiresQuizKey: false, coinCostToOpen: 0, rewardCoins: 25, rewardAmmo: 3, rewardFuel: 20, opened: false },
    { id: 'ch6', x: 610, y: 860, rarity: 'rare', requiresQuizKey: true, coinCostToOpen: 10, rewardCoins: 40, rewardAmmo: 4, rewardFuel: 30, opened: false },
    { id: 'ch7', x: 1120, y: 820, rarity: 'legendary', requiresQuizKey: true, coinCostToOpen: 20, rewardCoins: 65, rewardAmmo: 5, rewardFuel: 50, opened: false },
  ];

  const enemies: AdventureEnemy[] = [
    {
      id: 'e_wolf_1',
      kind: 'wolf',
      name: 'זאב הצללים',
      emoji: '🐺',
      imageUrl: '/kids-arena/boss-shadow.jpg',
      x: 470,
      y: 330,
      homeX: 470,
      homeY: 330,
      hp: 3,
      maxHp: 3,
      speed: 1.15,
      radius: 26,
      rewardCoins: 22,
      rewardXp: 12,
      defeated: false,
      hitFlashUntil: 0,
    },
    {
      id: 'e_wolf_2',
      kind: 'wolf',
      name: 'זאב הקרח',
      emoji: '🐺',
      imageUrl: '/kids-arena/boss-frost.jpg',
      x: 1180,
      y: 280,
      homeX: 1180,
      homeY: 280,
      hp: 4,
      maxHp: 4,
      speed: 1.25,
      radius: 26,
      rewardCoins: 28,
      rewardXp: 15,
      defeated: false,
      hitFlashUntil: 0,
    },
    {
      id: 'e_snake_1',
      kind: 'snake',
      name: 'נחש הקריסטל',
      emoji: '🐍',
      imageUrl: '/kids-arena/boss-glitch.jpg',
      x: 420,
      y: 780,
      homeX: 420,
      homeY: 780,
      hp: 4,
      maxHp: 4,
      speed: 1.2,
      radius: 26,
      rewardCoins: 30,
      rewardXp: 16,
      defeated: false,
      hitFlashUntil: 0,
    },
    {
      id: 'e_boss_king',
      kind: 'king_boss',
      name: '👑 מלך הבוסים (לבה)',
      emoji: '👑',
      imageUrl: '/kids-arena/boss-lava.jpg',
      x: 1310,
      y: 890,
      homeX: 1310,
      homeY: 890,
      hp: 9,
      maxHp: 9,
      speed: 1.35,
      radius: 36,
      rewardCoins: 80,
      rewardXp: 40,
      defeated: false,
      hitFlashUntil: 0,
    },
  ];

  return { chests, enemies, landmarks };
}
