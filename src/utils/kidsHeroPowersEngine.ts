/**
 * Single Source of Truth (DRY) for Brawl Stars-style Hero Powers & Learning-Curve Hypercharge.
 * Used identically in:
 * - Lobby (`CalendarKidsRobloxStageHub.tsx`) — Power Inspector & Stage Power Bar
 * - 2.5D Adventure World (`CalendarKidsAdventureModal.tsx`) — live speed, shield, damage, SUPER NOVA & coins
 * - Future PvP Duels (with fair cap!)
 */

export interface HeroPowerProfile {
  heroId: string;
  speedRating: 1 | 2 | 3 | 4 | 5;
  damageRating: 1 | 2 | 3 | 4 | 5;
  defenseRating: 1 | 2 | 3 | 4 | 5;
  speedMult: number;
  damageBonus: number;
  bonusShieldHits: number;
  superDamage: number;
  superRadius: number;
  superFreezeMs: number;
  superChargeMult: number;
  coinBonusMult: number;
  passiveIcon: string;
  passiveTitle: string;
  passiveDescription: string;
}

export interface LearningHyperchargeState {
  active: boolean;
  tierLabel: string;
  damageMult: number;
  superChargeMult: number;
  badgeText: string;
  explanation: string;
}

const HERO_POWERS: Record<string, HeroPowerProfile> = {
  'hero-ninja': {
    heroId: 'hero-ninja',
    speedRating: 4,
    damageRating: 2,
    defenseRating: 2,
    speedMult: 1.12,
    damageBonus: 0,
    bonusShieldHits: 0,
    superDamage: 4,
    superRadius: 330,
    superFreezeMs: 3500,
    superChargeMult: 1.15,
    coinBonusMult: 1.0,
    passiveIcon: '⚡',
    passiveTitle: 'צעד הברק',
    passiveDescription: 'ריצה מהירה יותר (+12%) וטעינת SUPER מהירה יותר!',
  },
  'hero-robo': {
    heroId: 'hero-robo',
    speedRating: 3,
    damageRating: 3,
    defenseRating: 4,
    speedMult: 1.06,
    damageBonus: 1,
    bonusShieldHits: 1,
    superDamage: 5,
    superRadius: 340,
    superFreezeMs: 3800,
    superChargeMult: 1.1,
    coinBonusMult: 1.05,
    passiveIcon: '🛡️',
    passiveTitle: 'שריון לייזר',
    passiveDescription: 'מתחיל כל שלב עם +1 מגן אנרגיה אוטומטי ו-+1 נזק!',
  },
  'hero-astro': {
    heroId: 'hero-astro',
    speedRating: 4,
    damageRating: 3,
    defenseRating: 3,
    speedMult: 1.14,
    damageBonus: 1,
    bonusShieldHits: 1,
    superDamage: 5,
    superRadius: 365,
    superFreezeMs: 4000,
    superChargeMult: 1.15,
    coinBonusMult: 1.15,
    passiveIcon: '☄️',
    passiveTitle: 'שדה כבידה',
    passiveDescription: '+15% בונוס מטבעות וטווח SUPER רחב יותר!',
  },
  'hero-phoenix': {
    heroId: 'hero-phoenix',
    speedRating: 4,
    damageRating: 4,
    defenseRating: 3,
    speedMult: 1.16,
    damageBonus: 1,
    bonusShieldHits: 1,
    superDamage: 6,
    superRadius: 375,
    superFreezeMs: 4000,
    superChargeMult: 1.2,
    coinBonusMult: 1.15,
    passiveIcon: '🦅',
    passiveTitle: 'כנפי עוף החול',
    passiveDescription: 'פיצוץ SUPER לוהט (-6 נזק) וריצה מהירה +16%!',
  },
  'hero-dragon': {
    heroId: 'hero-dragon',
    speedRating: 3,
    damageRating: 5,
    defenseRating: 4,
    speedMult: 1.12,
    damageBonus: 2,
    bonusShieldHits: 2,
    superDamage: 7,
    superRadius: 390,
    superFreezeMs: 4200,
    superChargeMult: 1.25,
    coinBonusMult: 1.2,
    passiveIcon: '🐉',
    passiveTitle: 'נשימת לבה',
    passiveDescription: '+2 נזק לכל ירייה, +2 מגנים ו-SUPER אש עוצמתי!',
  },
  'hero-shadow': {
    heroId: 'hero-shadow',
    speedRating: 5,
    damageRating: 4,
    defenseRating: 3,
    speedMult: 1.25,
    damageBonus: 2,
    bonusShieldHits: 1,
    superDamage: 6,
    superRadius: 380,
    superFreezeMs: 4500,
    superChargeMult: 1.35,
    coinBonusMult: 1.2,
    passiveIcon: '🌑',
    passiveTitle: 'אדון הצללים',
    passiveDescription: 'מהירות שיא (+25%) וטעינת SUPER מהירה ב-35%!',
  },
  'hero-titan': {
    heroId: 'hero-titan',
    speedRating: 3,
    damageRating: 4,
    defenseRating: 5,
    speedMult: 1.08,
    damageBonus: 2,
    bonusShieldHits: 3,
    superDamage: 7,
    superRadius: 400,
    superFreezeMs: 4800,
    superChargeMult: 1.2,
    coinBonusMult: 1.2,
    passiveIcon: '🔨',
    passiveTitle: 'מגן הטיטאן',
    passiveDescription: '+3 מגני ברזל אוטומטיים ורעידת אדמה ענקית ב-SUPER!',
  },
  'hero-samurai': {
    heroId: 'hero-samurai',
    speedRating: 5,
    damageRating: 5,
    defenseRating: 3,
    speedMult: 1.24,
    damageBonus: 2,
    bonusShieldHits: 2,
    superDamage: 7,
    superRadius: 395,
    superFreezeMs: 4400,
    superChargeMult: 1.35,
    coinBonusMult: 1.25,
    passiveIcon: '⚔️',
    passiveTitle: 'להב הניאון',
    passiveDescription: 'חיתוך קטאנה מהיר (+24% מהירות) ו-+25% מטבעות!',
  },
  'hero-king': {
    heroId: 'hero-king',
    speedRating: 4,
    damageRating: 5,
    defenseRating: 5,
    speedMult: 1.2,
    damageBonus: 2,
    bonusShieldHits: 3,
    superDamage: 8,
    superRadius: 420,
    superFreezeMs: 5000,
    superChargeMult: 1.35,
    coinBonusMult: 1.35,
    passiveIcon: '👑',
    passiveTitle: 'אוצר המלך',
    passiveDescription: '+35% מטבעות בכל שלב, +3 מגנים ו-SUPER זהב (-8)!',
  },
  'hero-frostqueen': {
    heroId: 'hero-frostqueen',
    speedRating: 4,
    damageRating: 4,
    defenseRating: 5,
    speedMult: 1.2,
    damageBonus: 2,
    bonusShieldHits: 3,
    superDamage: 7,
    superRadius: 440,
    superFreezeMs: 6500,
    superChargeMult: 1.35,
    coinBonusMult: 1.3,
    passiveIcon: '❄️',
    passiveTitle: 'סופת שלג מלכותית',
    passiveDescription: 'הקפאת אויבים כפולה (6.5 שניות!) וטווח SUPER ענק!',
  },
  'hero-wizard': {
    heroId: 'hero-wizard',
    speedRating: 4,
    damageRating: 5,
    defenseRating: 4,
    speedMult: 1.2,
    damageBonus: 3,
    bonusShieldHits: 2,
    superDamage: 8,
    superRadius: 440,
    superFreezeMs: 5200,
    superChargeMult: 1.5,
    coinBonusMult: 1.3,
    passiveIcon: '🔮',
    passiveTitle: 'טעינה קסומה',
    passiveDescription: 'טעינת SUPER מהירה פי 1.5 ו-+3 נזק קסם!',
  },
  'hero-galaxy': {
    heroId: 'hero-galaxy',
    speedRating: 5,
    damageRating: 5,
    defenseRating: 5,
    speedMult: 1.26,
    damageBonus: 3,
    bonusShieldHits: 3,
    superDamage: 8,
    superRadius: 460,
    superFreezeMs: 5500,
    superChargeMult: 1.45,
    coinBonusMult: 1.35,
    passiveIcon: '🌌',
    passiveTitle: 'סופרנובה קוסמית',
    passiveDescription: 'כוח מאוזן ברמה אגדית: מהירות +26%, +3 נזק ו-+3 מגנים!',
  },
  'hero-cyberwolf': {
    heroId: 'hero-cyberwolf',
    speedRating: 5,
    damageRating: 5,
    defenseRating: 5,
    speedMult: 1.32,
    damageBonus: 3,
    bonusShieldHits: 3,
    superDamage: 9,
    superRadius: 460,
    superFreezeMs: 5500,
    superChargeMult: 1.55,
    coinBonusMult: 1.4,
    passiveIcon: '🐺',
    passiveTitle: 'שאגת אלפא מיתית',
    passiveDescription: 'מהירות אלפא +32%, SUPER מיתי (-9 נזק) ו-+40% מטבעות!',
  },
  'hero-omega': {
    heroId: 'hero-omega',
    speedRating: 5,
    damageRating: 5,
    defenseRating: 5,
    speedMult: 1.32,
    damageBonus: 3,
    bonusShieldHits: 4,
    superDamage: 9,
    superRadius: 470,
    superFreezeMs: 6000,
    superChargeMult: 1.55,
    coinBonusMult: 1.45,
    passiveIcon: '🐉',
    passiveTitle: 'קיסר הדרקונים',
    passiveDescription: '+4 מגנים, SUPER קיסרי אדיר ו-+45% מטבעות!',
  },
  'hero-prism': {
    heroId: 'hero-prism',
    speedRating: 5,
    damageRating: 5,
    defenseRating: 5,
    speedMult: 1.35,
    damageBonus: 3,
    bonusShieldHits: 4,
    superDamage: 9,
    superRadius: 480,
    superFreezeMs: 6200,
    superChargeMult: 1.6,
    coinBonusMult: 1.5,
    passiveIcon: '🌈',
    passiveTitle: 'קריסטל סודי',
    passiveDescription: 'כוח סודי: +50% מטבעות, טעינת SUPER פי 1.6 ו-+4 מגנים!',
  },
  'hero-eternal': {
    heroId: 'hero-eternal',
    speedRating: 5,
    damageRating: 5,
    defenseRating: 5,
    speedMult: 1.38,
    damageBonus: 3,
    bonusShieldHits: 4,
    superDamage: 10,
    superRadius: 500,
    superFreezeMs: 6500,
    superChargeMult: 1.65,
    coinBonusMult: 1.5,
    passiveIcon: '✨',
    passiveTitle: 'נצח האגדות',
    passiveDescription: 'הגיבור החזק ביותר: מהירות +38%, SUPER אינסוף (-10) ו-+50% מטבעות!',
  },
};

export function getHeroPowerProfile(heroId?: string | null): HeroPowerProfile {
  const clean = String(heroId || '').trim();
  if (clean && HERO_POWERS[clean]) return HERO_POWERS[clean];
  if (clean === 'cyber_ninja') return HERO_POWERS['hero-ninja'];
  if (clean === 'royal_king') return HERO_POWERS['hero-king'];
  return HERO_POWERS['hero-ninja'];
}

/**
 * Computes Brawl Stars-style "Brain Hypercharge" from the child's Learning Curve!
 * Rewards BOTH upward improvement (even 30% -> 45%!) AND high mastery (>= 80%),
 * so weaker students feel rewarded for effort & focus without ever feeling punished!
 */
export function computeLearningHypercharge(
  growthMultiplier = 1.0,
  currentMasteryPct = 0
): LearningHyperchargeState {
  const g = Number(growthMultiplier) || 1.0;
  const m = Number(currentMasteryPct) || 0;

  if (g >= 1.2 || m >= 85) {
    return {
      active: true,
      tierLabel: 'HYPERCHARGE MAX 🔥',
      damageMult: 1.25,
      superChargeMult: 1.3,
      badgeText: '🧠⚡ HYPERCHARGE +25%',
      explanation: 'עקומת הלמידה שלך במגמת עלייה חזקה! +25% נזק ו-+30% טעינת SUPER!',
    };
  }
  if (g > 1.0 || m >= 65) {
    return {
      active: true,
      tierLabel: 'טעינת מוח פעילה ⚡',
      damageMult: 1.15,
      superChargeMult: 1.18,
      badgeText: '🧠⚡ טעינת מוח +15%',
      explanation: 'כל הכבוד על הריכוז בלימודים! +15% נזק ו-+18% טעינת SUPER!',
    };
  }
  return {
    active: false,
    tierLabel: 'טעינת מוח מוכנה להפעלה',
    damageMult: 1.0,
    superChargeMult: 1.0,
    badgeText: '🧠 ענה נכון בלי לנחש → HYPERCHARGE!',
    explanation: 'תרגל מילים בלי ניחושים כדי להעלות את עקומת הלמידה ולהדליק +25% כוח-על!',
  };
}
