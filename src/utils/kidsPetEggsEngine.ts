'use client';

import type { AdventureItemRarity } from './kidsAdventureEngine';

export interface KidsCompanionPetDef {
  id: string;
  name: string;
  emoji: string;
  rarity: AdventureItemRarity;
  /** Extra movement speed multiplier (e.g. 0.15 = +15%) */
  speedBonus: number;
  /** Extra coin multiplier (e.g. 0.25 = +25%) */
  coinBonus: number;
  /** Companion auto-attack bolt damage (0 = passive companion) */
  autoAttackDamage: number;
  auraColor: string;
  tagline: string;
}

export interface KidsPetEggDef {
  id: 'egg_forest' | 'egg_gold' | 'egg_galaxy' | 'egg_omega';
  name: string;
  emoji: string;
  rarity: AdventureItemRarity;
  costCoins: number;
  gradient: string;
  borderColor: string;
  /** Published transparent drop rates summing to 100 (App Store / Google Play compliant) */
  odds: Array<{ rarity: AdventureItemRarity; percent: number }>;
}

export const KIDS_COMPANION_PETS: KidsCompanionPetDef[] = [
  {
    id: 'pet_pup',
    name: 'גור פיקסל',
    emoji: '🐶',
    rarity: 'common',
    speedBonus: 0.08,
    coinBonus: 0.05,
    autoAttackDamage: 0,
    auraColor: '#94a3b8',
    tagline: 'חבר נאמן שמאיץ את הריצה',
  },
  {
    id: 'pet_cat',
    name: 'חתול ניאון',
    emoji: '🐱',
    rarity: 'common',
    speedBonus: 0.05,
    coinBonus: 0.1,
    autoAttackDamage: 0,
    auraColor: '#cbd5e1',
    tagline: 'מריח מטבעות זהב ממרחק',
  },
  {
    id: 'pet_fox',
    name: 'שועל סייבר',
    emoji: '🦊',
    rarity: 'rare',
    speedBonus: 0.12,
    coinBonus: 0.15,
    autoAttackDamage: 1,
    auraColor: '#38bdf8',
    tagline: 'יורה ניצוצות כחולים על אויבים',
  },
  {
    id: 'pet_owl',
    name: 'ינשוף חכם',
    emoji: '🦉',
    rarity: 'rare',
    speedBonus: 0.1,
    coinBonus: 0.2,
    autoAttackDamage: 1,
    auraColor: '#22d3ee',
    tagline: 'מכפיל מטבעות ומגן מהאוויר',
  },
  {
    id: 'pet_panda',
    name: 'פנדה נינג׳ה',
    emoji: '🐼',
    rarity: 'epic',
    speedBonus: 0.16,
    coinBonus: 0.2,
    autoAttackDamage: 2,
    auraColor: '#c084fc',
    tagline: 'שוריקן סגול אוטומטי על בוסים',
  },
  {
    id: 'pet_wolf',
    name: 'זאב ברק',
    emoji: '🐺',
    rarity: 'epic',
    speedBonus: 0.2,
    coinBonus: 0.22,
    autoAttackDamage: 2,
    auraColor: '#a855f7',
    tagline: 'מהיר כברק ותוקף זאבים',
  },
  {
    id: 'pet_lion',
    name: 'אריה הזהב',
    emoji: '🦁',
    rarity: 'legendary',
    speedBonus: 0.24,
    coinBonus: 0.28,
    autoAttackDamage: 3,
    auraColor: '#facc15',
    tagline: 'שאגת זהב שממיסה מפלצות',
  },
  {
    id: 'pet_unicorn',
    name: 'חד־קרן קריסטל',
    emoji: '🦄',
    rarity: 'legendary',
    speedBonus: 0.26,
    coinBonus: 0.32,
    autoAttackDamage: 3,
    auraColor: '#fde047',
    tagline: 'קרן קסם מוזהבת ובונוס אוצר',
  },
  {
    id: 'pet_phoenix',
    name: 'עוף חול מיתי',
    emoji: '🦅',
    rarity: 'mythic',
    speedBonus: 0.3,
    coinBonus: 0.38,
    autoAttackDamage: 4,
    auraColor: '#f43f5e',
    tagline: 'מטיל כדורי אש מיתיים בלי הפסקה',
  },
  {
    id: 'pet_dragon',
    name: 'דרקון לבה מיתי',
    emoji: '🐉',
    rarity: 'mythic',
    speedBonus: 0.32,
    coinBonus: 0.42,
    autoAttackDamage: 4,
    auraColor: '#fb7185',
    tagline: 'נשימת לבה עוצמתית על כל אויב',
  },
  {
    id: 'pet_prism_fox',
    name: 'שועל פריזמה סודי',
    emoji: '🦊',
    rarity: 'secret',
    speedBonus: 0.36,
    coinBonus: 0.48,
    autoAttackDamage: 5,
    auraColor: '#f472b6',
    tagline: 'נדירות סודית 🌈 — הילת קשת וכוח פריזמה',
  },
  {
    id: 'pet_omega_dragon',
    name: 'דרקון האינסוף סודי',
    emoji: '🐉',
    rarity: 'secret',
    speedBonus: 0.42,
    coinBonus: 0.55,
    autoAttackDamage: 6,
    auraColor: '#f59e0b',
    tagline: 'החיה הנדירה במשחק 🌈 — כוח קוסמי עליון!',
  },
];

export const KIDS_PET_EGGS: KidsPetEggDef[] = [
  {
    id: 'egg_forest',
    name: 'ביצת יער הקסם',
    emoji: '🥚',
    rarity: 'rare',
    costCoins: 2500,
    gradient: 'linear-gradient(135deg, #065f46, #10b981)',
    borderColor: '#34d399',
    odds: [
      { rarity: 'common', percent: 55 },
      { rarity: 'rare', percent: 30 },
      { rarity: 'epic', percent: 12 },
      { rarity: 'legendary', percent: 3 },
    ],
  },
  {
    id: 'egg_gold',
    name: 'ביצת הזהב המלכותית',
    emoji: '🥚',
    rarity: 'epic',
    costCoins: 15000,
    gradient: 'linear-gradient(135deg, #92400e, #f59e0b)',
    borderColor: '#facc15',
    odds: [
      { rarity: 'rare', percent: 42 },
      { rarity: 'epic', percent: 36 },
      { rarity: 'legendary', percent: 17 },
      { rarity: 'mythic', percent: 5 },
    ],
  },
  {
    id: 'egg_galaxy',
    name: 'ביצת הגלקסיה',
    emoji: '🌌',
    rarity: 'legendary',
    costCoins: 50000,
    gradient: 'linear-gradient(135deg, #312e81, #7c3aed, #ec4899)',
    borderColor: '#c084fc',
    odds: [
      { rarity: 'epic', percent: 38 },
      { rarity: 'legendary', percent: 38 },
      { rarity: 'mythic', percent: 20 },
      { rarity: 'secret', percent: 4 },
    ],
  },
  {
    id: 'egg_omega',
    name: 'ביצת אומגה מיתית',
    emoji: '🔥',
    rarity: 'secret',
    costCoins: 150000,
    gradient: 'linear-gradient(135deg, #be123c, #f59e0b, #ec4899)',
    borderColor: '#f472b6',
    odds: [
      { rarity: 'legendary', percent: 43 },
      { rarity: 'mythic', percent: 45 },
      { rarity: 'secret', percent: 12 },
    ],
  },
];

export function getCompanionPetById(id?: string | null): KidsCompanionPetDef | null {
  if (!id) return null;
  return KIDS_COMPANION_PETS.find((p) => p.id === id) || null;
}

/**
 * Rolls a pet from an egg according to its exact published drop rates.
 * If the child already owns the rolled pet, grants a 25% coin refund so it always feels rewarding!
 */
export function rollPetFromEgg(
  egg: KidsPetEggDef,
  ownedPetIds: string[]
): { pet: KidsCompanionPetDef; isDuplicate: boolean; duplicateRefundCoins: number } {
  const roll = Math.random() * 100;
  let acc = 0;
  let pickedRarity: AdventureItemRarity = egg.odds[egg.odds.length - 1].rarity;
  for (const row of egg.odds) {
    acc += row.percent;
    if (roll <= acc) {
      pickedRarity = row.rarity;
      break;
    }
  }
  const pool = KIDS_COMPANION_PETS.filter((p) => p.rarity === pickedRarity);
  const pet = pool[Math.floor(Math.random() * pool.length)] || KIDS_COMPANION_PETS[0];
  const isDuplicate = ownedPetIds.includes(pet.id);
  const duplicateRefundCoins = isDuplicate ? Math.round(egg.costCoins * 0.25) : 0;
  return { pet, isDuplicate, duplicateRefundCoins };
}
