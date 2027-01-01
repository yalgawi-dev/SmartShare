'use client';

import type { AdventureItemRarity } from './kidsAdventureEngine';

export type PetSuperpowerType =
  | 'speed_dash'
  | 'coin_magnet'
  | 'shield_guard'
  | 'frost_slow'
  | 'fire_bolt'
  | 'heal_aura'
  | 'treasure_radar'
  | 'cosmic_nova';

export interface KidsCompanionPetDef {
  id: string;
  name: string;
  /** English animal name taught naturally on rescue, egg hatch, and album view! */
  englishName: string;
  /** Home country biome (1=Amazon, 2=Egypt, 3=Iceland, 4=Japan, 5=Star City, 6=Coral Ocean) */
  biomeIndex: 1 | 2 | 3 | 4 | 5 | 6;
  emoji: string;
  rarity: AdventureItemRarity;
  /** Extra movement speed multiplier (e.g. 0.15 = +15%) */
  speedBonus: number;
  /** Extra coin multiplier (e.g. 0.25 = +25%) */
  coinBonus: number;
  /** Companion auto-attack bolt damage (0 = passive companion) */
  autoAttackDamage: number;
  /** Unique active/passive gameplay superpower that justifies switching pets! */
  superpowerType: PetSuperpowerType;
  superpowerName: string;
  superpowerDesc: string;
  /** Collectible study value displayed above the pet in the 3D Sanctuary Base (Steal-a-Brainrot style) */
  studyValueCoins: number;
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
  // 1: Amazon Rainforest (Brazil)
  {
    id: 'pet_pup',
    name: 'גור פיקסל',
    englishName: 'Puppy',
    biomeIndex: 1,
    emoji: '🐶',
    rarity: 'common',
    speedBonus: 0.3,
    coinBonus: 0.05,
    autoAttackDamage: 0,
    superpowerType: 'speed_dash',
    superpowerName: '💨 טורבו ריצה',
    superpowerDesc: 'מאיץ את הריצה שלך ב-30% תמיד + זינוק טורבו!',
    studyValueCoins: 1200,
    auraColor: '#38bdf8',
    tagline: 'חבר נאמן שמאיץ את הריצה בצורה מורגשת!',
  },
  {
    id: 'pet_parrot',
    name: 'תוכי האמזונס',
    englishName: 'Parrot',
    biomeIndex: 1,
    emoji: '🦜',
    rarity: 'rare',
    speedBonus: 0.12,
    coinBonus: 0.18,
    autoAttackDamage: 1,
    superpowerType: 'treasure_radar',
    superpowerName: '🧭 רדאר אוצרות',
    superpowerDesc: 'פותח תיבות מרחוק ומגדיל מטבעות לימוד',
    studyValueCoins: 3800,
    auraColor: '#22c55e',
    tagline: 'עף ביער הגשם ומאתר תיבות זהב',
  },
  {
    id: 'pet_panda',
    name: 'פנדה נינג׳ה',
    englishName: 'Panda',
    biomeIndex: 1,
    emoji: '🐼',
    rarity: 'epic',
    speedBonus: 0.16,
    coinBonus: 0.2,
    autoAttackDamage: 2,
    superpowerType: 'fire_bolt',
    superpowerName: '🌀 שוריקן אוטומטי',
    superpowerDesc: 'יורה שוריקנים אוטומטיים על בוסים ומפלצות',
    studyValueCoins: 12500,
    auraColor: '#c084fc',
    tagline: 'שוריקן סגול אוטומטי על בוסים',
  },
  // 2: Egypt Pyramids
  {
    id: 'pet_cat',
    name: 'חתול פרעה',
    englishName: 'Cat',
    biomeIndex: 2,
    emoji: '🐱',
    rarity: 'common',
    speedBonus: 0.06,
    coinBonus: 0.14,
    autoAttackDamage: 0,
    superpowerType: 'coin_magnet',
    superpowerName: '🧲 מגנט אוצרות',
    superpowerDesc: 'מושך אוטומטית תיבות ומטבעות מרחוק',
    studyValueCoins: 1500,
    auraColor: '#cbd5e1',
    tagline: 'מריח מטבעות זהב ממרחק',
  },
  {
    id: 'pet_camel',
    name: 'גמל הפירמידות',
    englishName: 'Camel',
    biomeIndex: 2,
    emoji: '🐪',
    rarity: 'rare',
    speedBonus: 0.14,
    coinBonus: 0.18,
    autoAttackDamage: 1,
    superpowerType: 'shield_guard',
    superpowerName: '🛡️ מגן המדבר',
    superpowerDesc: 'חוסם אוטומטית מכה ממפלצת או בוס כל 18 שניות',
    studyValueCoins: 4200,
    auraColor: '#f59e0b',
    tagline: 'חוצה דיונות זהב ומגן עליך במדבר',
  },
  {
    id: 'pet_lion',
    name: 'אריה הזהב',
    englishName: 'Lion',
    biomeIndex: 2,
    emoji: '🦁',
    rarity: 'legendary',
    speedBonus: 0.24,
    coinBonus: 0.28,
    autoAttackDamage: 3,
    superpowerType: 'shield_guard',
    superpowerName: '🛡️ שאגת מגן ואש',
    superpowerDesc: 'מגן אוטומטי + ירי זהב עוצמתי על בוסים',
    studyValueCoins: 36000,
    auraColor: '#facc15',
    tagline: 'שאגת זהב שממיסה מפלצות ומגנה עליך',
  },
  // 3: Iceland Arctic Peaks
  {
    id: 'pet_penguin',
    name: 'פינגווין הקוטב',
    englishName: 'Penguin',
    biomeIndex: 3,
    emoji: '🐧',
    rarity: 'common',
    speedBonus: 0.1,
    coinBonus: 0.12,
    autoAttackDamage: 0,
    superpowerType: 'frost_slow',
    superpowerName: '❄️ גל קרח מאט',
    superpowerDesc: 'מאט מפלצות ובוסים סביבך ב-35%',
    studyValueCoins: 1600,
    auraColor: '#38bdf8',
    tagline: 'מחליק על הקרח ומאט אויבים',
  },
  {
    id: 'pet_owl',
    name: 'ינשוף שלג חכם',
    englishName: 'Owl',
    biomeIndex: 3,
    emoji: '🦉',
    rarity: 'rare',
    speedBonus: 0.1,
    coinBonus: 0.22,
    autoAttackDamage: 1,
    superpowerType: 'treasure_radar',
    superpowerName: '🦉 עין אוצרות',
    superpowerDesc: 'בונוס מטבעות לימוד + ירי אווירי',
    studyValueCoins: 4500,
    auraColor: '#22d3ee',
    tagline: 'מכפיל מטבעות ומגן מהאוויר',
  },
  {
    id: 'pet_wolf',
    name: 'זאב ברק קפוא',
    englishName: 'Wolf',
    biomeIndex: 3,
    emoji: '🐺',
    rarity: 'epic',
    speedBonus: 0.22,
    coinBonus: 0.22,
    autoAttackDamage: 2,
    superpowerType: 'frost_slow',
    superpowerName: '❄️⚡ ברק מקפיא',
    superpowerDesc: 'מאט אויבים ב-35% ותוקף מרחוק',
    studyValueCoins: 14000,
    auraColor: '#a855f7',
    tagline: 'מהיר כברק ומקפיא אויבים',
  },
  // 4: Japan Dragon Island
  {
    id: 'pet_fox',
    name: 'שועל סייבר',
    englishName: 'Fox',
    biomeIndex: 4,
    emoji: '🦊',
    rarity: 'rare',
    speedBonus: 0.14,
    coinBonus: 0.15,
    autoAttackDamage: 1,
    superpowerType: 'fire_bolt',
    superpowerName: '⚡ ניצוץ סייבר',
    superpowerDesc: 'יורה ניצוצות כחולים על מפלצות שמתקרבות',
    studyValueCoins: 4800,
    auraColor: '#38bdf8',
    tagline: 'יורה ניצוצות כחולים על אויבים',
  },
  {
    id: 'pet_phoenix',
    name: 'עוף חול מיתי',
    englishName: 'Phoenix',
    biomeIndex: 4,
    emoji: '🦅',
    rarity: 'mythic',
    speedBonus: 0.3,
    coinBonus: 0.38,
    autoAttackDamage: 4,
    superpowerType: 'heal_aura',
    superpowerName: '🔥💚 תחייה ואש',
    superpowerDesc: 'מרפא אוטומטית כוח + מטיל כדורי אש מיתיים',
    studyValueCoins: 85000,
    auraColor: '#f43f5e',
    tagline: 'מטיל כדורי אש מיתיים ומרפא אותך',
  },
  {
    id: 'pet_dragon',
    name: 'דרקון לבה מיתי',
    englishName: 'Dragon',
    biomeIndex: 4,
    emoji: '🐉',
    rarity: 'mythic',
    speedBonus: 0.32,
    coinBonus: 0.42,
    autoAttackDamage: 4,
    superpowerType: 'fire_bolt',
    superpowerName: '🔥 נשימת לבה',
    superpowerDesc: 'ירי לבה אדיר על כל בוס ומפלצת במפה',
    studyValueCoins: 92000,
    auraColor: '#fb7185',
    tagline: 'נשימת לבה עוצמתית על כל אויב',
  },
  // 5: Star City Space
  {
    id: 'pet_unicorn',
    name: 'חד־קרן קריסטל',
    englishName: 'Unicorn',
    biomeIndex: 5,
    emoji: '🦄',
    rarity: 'legendary',
    speedBonus: 0.26,
    coinBonus: 0.32,
    autoAttackDamage: 3,
    superpowerType: 'heal_aura',
    superpowerName: '🦄💚 הילת ריפוי',
    superpowerDesc: 'מרפא כוח אוטומטית כל 25 שניות + בונוס אוצר',
    studyValueCoins: 42000,
    auraColor: '#fde047',
    tagline: 'קרן קסם מרפאה ובונוס אוצר',
  },
  {
    id: 'pet_prism_fox',
    name: 'שועל פריזמה סודי',
    englishName: 'Prism Fox',
    biomeIndex: 5,
    emoji: '🦊',
    rarity: 'secret',
    speedBonus: 0.36,
    coinBonus: 0.48,
    autoAttackDamage: 5,
    superpowerType: 'cosmic_nova',
    superpowerName: '🌈 הילת פריזמה',
    superpowerDesc: 'כוח משולב: מגן אוטומטי + מגנט אוצרות + אש קוסמית',
    studyValueCoins: 185000,
    auraColor: '#f472b6',
    tagline: 'נדירות סודית 🌈 — הילת קשת וכוח פריזמה',
  },
  {
    id: 'pet_omega_dragon',
    name: 'דרקון האינסוף סודי',
    englishName: 'Omega Dragon',
    biomeIndex: 5,
    emoji: '🐉',
    rarity: 'secret',
    speedBonus: 0.42,
    coinBonus: 0.55,
    autoAttackDamage: 6,
    superpowerType: 'cosmic_nova',
    superpowerName: '🌈👑 כוח אומגה עליון',
    superpowerDesc: 'מגן + מגנט + הקפאה + אש קוסמית בעוצמה מקסימלית!',
    studyValueCoins: 300000,
    auraColor: '#f59e0b',
    tagline: 'החיה הנדירה במשחק 🌈 — כוח קוסמי עליון!',
  },
  // 6: Coral Ocean Islands
  {
    id: 'pet_turtle',
    name: 'צב הים הירוק',
    englishName: 'Sea Turtle',
    biomeIndex: 6,
    emoji: '🐢',
    rarity: 'common',
    speedBonus: 0.1,
    coinBonus: 0.14,
    autoAttackDamage: 0,
    superpowerType: 'heal_aura',
    superpowerName: '💚 שריון מרפא',
    superpowerDesc: 'מרפא כוח אוטומטית תוך כדי השחייה והריצה',
    studyValueCoins: 1800,
    auraColor: '#14b8a6',
    tagline: 'שוחה בשוניות ומעניק ריפוי ימי',
  },
  {
    id: 'pet_dolphin',
    name: 'דולפין האלמוגים',
    englishName: 'Dolphin',
    biomeIndex: 6,
    emoji: '🐬',
    rarity: 'epic',
    speedBonus: 0.24,
    coinBonus: 0.25,
    autoAttackDamage: 2,
    superpowerType: 'coin_magnet',
    superpowerName: '🐬🧲 גל מגנטי',
    superpowerDesc: 'מהירות שיא + משיכת תיבות ומטבעות מרחוק',
    studyValueCoins: 16500,
    auraColor: '#06b6d4',
    tagline: 'קופץ מעל הגלים ומושך אוצרות',
  },
  {
    id: 'pet_shark',
    name: 'כריש היהלום',
    englishName: 'Shark',
    biomeIndex: 6,
    emoji: '🦈',
    rarity: 'legendary',
    speedBonus: 0.28,
    coinBonus: 0.34,
    autoAttackDamage: 4,
    superpowerType: 'shield_guard',
    superpowerName: '🦈🛡️ שריון יהלום',
    superpowerDesc: 'חוסם מכות אוטומטית + תקיפת יהלום אדירה',
    studyValueCoins: 45000,
    auraColor: '#3b82f6',
    tagline: 'מלך האוקיינוס הנדיר באיי האלמוגים!',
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
 * Picks a country-native animal from the World Rescue Album for the given stage,
 * weighted by rarity so common animals appear often while rare/legendary animals motivate exploring!
 */
export function pickCountryRescuePet(stageNum: number, slotIndex = 0): KidsCompanionPetDef {
  const biomeIdx = (((Math.max(1, Math.floor(stageNum || 1)) - 1) % 6) + 1) as 1 | 2 | 3 | 4 | 5 | 6;
  const nativePets = KIDS_COMPANION_PETS.filter((p) => p.biomeIndex === biomeIdx);
  if (nativePets.length === 0) return KIDS_COMPANION_PETS[0];
  // Slot 0 = usually common/first, Slot 1 = weighted roll, Slot 2 (boss cage) = higher chance for rarest!
  const roll = Math.random();
  if (slotIndex >= 2) {
    return roll < 0.55 ? nativePets[nativePets.length - 1] : nativePets[Math.min(1, nativePets.length - 1)];
  }
  if (roll < 0.14) return nativePets[nativePets.length - 1];
  if (roll < 0.48) return nativePets[Math.min(1, nativePets.length - 1)];
  return nativePets[0];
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
