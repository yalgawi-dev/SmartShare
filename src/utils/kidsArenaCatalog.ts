export type ArenaRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic' | 'secret';
export type ArenaPowerUpId = 'shield' | 'freeze' | 'rage';

export interface ArenaHeroDef {
  id: string;
  name: string;
  title: string;
  rarity: ArenaRarity;
  rarityLabel: string;
  costCoins: number;
  imageUrl: string;
  accentColor: string;
  glowColor: string;
  attackVerb: string;
  superVerb: string;
}

export interface ArenaBossDef {
  id: string;
  name: string;
  subtitle: string;
  difficultyLabel: string;
  maxHp: number;
  imageUrl: string;
  accentColor: string;
  winCoins: number;
  winXp: number;
}

export interface ArenaPowerUpDef {
  id: ArenaPowerUpId;
  name: string;
  icon: string;
  description: string;
  shortEffect: string;
  costCoins: number;
  accentColor: string;
}

export const ARENA_RARITY_STYLES: Record<
  ArenaRarity,
  { label: string; bg: string; border: string; text: string }
> = {
  common: {
    label: 'רגיל',
    bg: 'rgba(148, 163, 184, 0.22)',
    border: '#94a3b8',
    text: '#e2e8f0',
  },
  rare: {
    label: 'נדיר',
    bg: 'rgba(56, 189, 248, 0.24)',
    border: '#38bdf8',
    text: '#bae6fd',
  },
  epic: {
    label: 'אפי',
    bg: 'rgba(192, 132, 252, 0.26)',
    border: '#c084fc',
    text: '#f3e8ff',
  },
  legendary: {
    label: 'אגדי 👑',
    bg: 'rgba(250, 204, 21, 0.26)',
    border: '#facc15',
    text: '#fef08a',
  },
  mythic: {
    label: 'מיתי 🔥',
    bg: 'linear-gradient(135deg, rgba(244, 63, 94, 0.3), rgba(245, 158, 11, 0.26))',
    border: '#f43f5e',
    text: '#fda4af',
  },
  secret: {
    label: 'סודי 🌈',
    bg: 'linear-gradient(135deg, rgba(236, 72, 153, 0.34), rgba(56, 189, 248, 0.3), rgba(250, 204, 21, 0.3))',
    border: '#f472b6',
    text: '#fdf4ff',
  },
};

export const ARENA_HEROES: ArenaHeroDef[] = [
  {
    id: 'hero-ninja',
    name: 'נינג׳ה ספארק',
    title: 'לוחם הברק',
    rarity: 'common',
    rarityLabel: 'רגיל',
    costCoins: 0,
    imageUrl: '/kids-arena/hero-ninja.jpg',
    accentColor: '#38bdf8',
    glowColor: 'rgba(56, 189, 248, 0.45)',
    attackVerb: 'מכת ברק ⚡',
    superVerb: 'סופת ברקים עליונה ⚡⚡',
  },
  {
    id: 'hero-robo',
    name: 'רובו־סייבר',
    title: 'רובוט העתיד',
    rarity: 'rare',
    rarityLabel: 'נדיר 💎',
    costCoins: 600,
    imageUrl: '/kids-arena/hero-robo.jpg',
    accentColor: '#22d3ee',
    glowColor: 'rgba(34, 211, 238, 0.5)',
    attackVerb: 'קרן לייזר 💠',
    superVerb: 'תותח מגה־לייזר 💠💥',
  },
  {
    id: 'hero-astro',
    name: 'אסטרו־קיד',
    title: 'כוכב הגלקסיה',
    rarity: 'rare',
    rarityLabel: 'נדיר 💎',
    costCoins: 1400,
    imageUrl: '/kids-arena/hero-astro.jpg',
    accentColor: '#a855f7',
    glowColor: 'rgba(168, 85, 247, 0.5)',
    attackVerb: 'כוכב שביט ☄️',
    superVerb: 'מטר מטאורים ☄️✨',
  },
  {
    id: 'hero-phoenix',
    name: 'פיניקס האש',
    title: 'כנפי הלהבה',
    rarity: 'rare',
    rarityLabel: 'נדיר 💎',
    costCoins: 2400,
    imageUrl: '/kids-arena/hero-phoenix.jpg',
    accentColor: '#fb923c',
    glowColor: 'rgba(251, 146, 60, 0.55)',
    attackVerb: 'כנף אש 🦅',
    superVerb: 'פיצוץ עוף החול 🦅🔥',
  },
  {
    id: 'hero-dragon',
    name: 'בלייז הדרקון',
    title: 'שליט האש',
    rarity: 'epic',
    rarityLabel: 'אפי ⚡',
    costCoins: 8000,
    imageUrl: '/kids-arena/hero-dragon.jpg',
    accentColor: '#f97316',
    glowColor: 'rgba(249, 115, 22, 0.55)',
    attackVerb: 'להבת דרקון 🔥',
    superVerb: 'נשימת לבה אדירה 🐉🔥',
  },
  {
    id: 'hero-shadow',
    name: 'שאדו הנינג׳ה',
    title: 'אדון הצללים',
    rarity: 'epic',
    rarityLabel: 'אפי ⚡',
    costCoins: 12000,
    imageUrl: '/kids-arena/hero-shadow.jpg',
    accentColor: '#e879f9',
    glowColor: 'rgba(232, 121, 249, 0.55)',
    attackVerb: 'להב צללים 🌑',
    superVerb: 'חיתוך ממד הצל 🌑⚔️',
  },
  {
    id: 'hero-titan',
    name: 'טיטאן הברזל',
    title: 'מגן הרעם',
    rarity: 'epic',
    rarityLabel: 'אפי ⚡',
    costCoins: 15000,
    imageUrl: '/kids-arena/hero-titan.jpg',
    accentColor: '#34d399',
    glowColor: 'rgba(52, 211, 153, 0.55)',
    attackVerb: 'פטיש רעם 🔨',
    superVerb: 'רעידת אדמה טיטאנית 🔨⚡',
  },
  {
    id: 'hero-king',
    name: 'אביר הזהב',
    title: 'אגדת הזירה',
    rarity: 'legendary',
    rarityLabel: 'אגדי 👑',
    costCoins: 30000,
    imageUrl: '/kids-arena/hero-king.jpg',
    accentColor: '#facc15',
    glowColor: 'rgba(250, 204, 21, 0.6)',
    attackVerb: 'מכת כוכב על 👑',
    superVerb: 'חרב האלופים הזהובה 👑⚔️',
  },
  {
    id: 'hero-wizard',
    name: 'מרלין הקוסם',
    title: 'אדון הכשפים',
    rarity: 'legendary',
    rarityLabel: 'אגדי 👑',
    costCoins: 42000,
    imageUrl: '/kids-arena/hero-wizard.jpg',
    accentColor: '#c084fc',
    glowColor: 'rgba(192, 132, 252, 0.65)',
    attackVerb: 'כדור קסם 🔮',
    superVerb: 'סופת קריסטל עתיקה 🔮✨',
  },
  {
    id: 'hero-galaxy',
    name: 'שומר הגלקסיה',
    title: 'כוח הסופרנובה',
    rarity: 'legendary',
    rarityLabel: 'אגדי 👑',
    costCoins: 55000,
    imageUrl: '/kids-arena/hero-galaxy.jpg',
    accentColor: '#fde047',
    glowColor: 'rgba(253, 224, 71, 0.7)',
    attackVerb: 'קרן כוכבים 🌌',
    superVerb: 'פיצוץ סופרנובה קוסמי 🌌💥',
  },
  {
    id: 'hero-samurai',
    name: 'סמוראי ניאון',
    title: 'להב הסייבר',
    rarity: 'epic',
    rarityLabel: 'אפי ⚡',
    costCoins: 18000,
    imageUrl: '/kids-arena/hero-samurai.jpg',
    accentColor: '#22d3ee',
    glowColor: 'rgba(34, 211, 238, 0.6)',
    attackVerb: 'חיתוך קטאנה ⚔️',
    superVerb: 'סופת ניאון סמוראית ⚡⚔️',
  },
  {
    id: 'hero-frostqueen',
    name: 'מלכת הקרח',
    title: 'שליטת הקריסטל',
    rarity: 'legendary',
    rarityLabel: 'אגדי 👑',
    costCoins: 36000,
    imageUrl: '/kids-arena/hero-frostqueen.jpg',
    accentColor: '#38bdf8',
    glowColor: 'rgba(56, 189, 248, 0.65)',
    attackVerb: 'חץ קרח ❄️',
    superVerb: 'סופת שלג מלכותית ❄️👑',
  },
  {
    id: 'hero-cyberwolf',
    name: 'זאב הסייבר',
    title: 'אלפא של אש',
    rarity: 'mythic',
    rarityLabel: 'מיתי 🔥',
    costCoins: 95000,
    imageUrl: '/kids-arena/hero-cyberwolf.jpg',
    accentColor: '#f43f5e',
    glowColor: 'rgba(244, 63, 94, 0.72)',
    attackVerb: 'ציפורן פלזמה 🐺',
    superVerb: 'שאגת אלפא מיתית 🐺🔥',
  },
  {
    id: 'hero-omega',
    name: 'אומגה מלך הדרקונים',
    title: 'קיסר הכוכבים',
    rarity: 'mythic',
    rarityLabel: 'מיתי 🔥',
    costCoins: 150000,
    imageUrl: '/kids-arena/hero-omega.jpg',
    accentColor: '#f59e0b',
    glowColor: 'rgba(245, 158, 11, 0.8)',
    attackVerb: 'להבת אומגה 🐉',
    superVerb: 'פיצוץ קיסר הגלקסיה 🐉🔥👑',
  },
  {
    id: 'hero-prism',
    name: 'קיסר הקריסטל',
    title: 'נדירות סודית 🌈',
    rarity: 'secret',
    rarityLabel: 'סודי 🌈',
    costCoins: 250000,
    imageUrl: '/kids-arena/hero-prism.jpg',
    accentColor: '#f472b6',
    glowColor: 'rgba(244, 114, 182, 0.85)',
    attackVerb: 'קרן פריזמה 🌈',
    superVerb: 'פיצוץ קריסטל אינסופי 🌈💎💥',
  },
  {
    id: 'hero-eternal',
    name: 'אל האינסוף (ETERNAL)',
    title: 'אלוף האגדות העליון',
    rarity: 'secret',
    rarityLabel: 'סודי 🌈',
    costCoins: 500000,
    imageUrl: '/kids-arena/hero-eternal.jpg',
    accentColor: '#fde047',
    glowColor: 'rgba(253, 224, 71, 0.9)',
    attackVerb: 'ברק נצח ✨',
    superVerb: 'סופרנובת האינסוף 🌌🌈👑',
  },
];

export const ARENA_BOSSES: ArenaBossDef[] = [
  {
    id: 'boss-glitch',
    name: 'ד״ר גליץ׳',
    subtitle: 'מפלצת הקוד הסגולה',
    difficultyLabel: '⭐ מתחיל',
    maxHp: 100,
    imageUrl: '/kids-arena/boss-glitch.jpg',
    accentColor: '#c084fc',
    winCoins: 60,
    winXp: 35,
  },
  {
    id: 'boss-frost',
    name: 'ענק הקרח',
    subtitle: 'שליט הקיפאון',
    difficultyLabel: '⭐⭐ מאתגר',
    maxHp: 100,
    imageUrl: '/kids-arena/boss-frost.jpg',
    accentColor: '#38bdf8',
    winCoins: 70,
    winXp: 40,
  },
  {
    id: 'boss-lava',
    name: 'מלך הלבה',
    subtitle: 'ענק הר הגעש',
    difficultyLabel: '🔥🔥 חזק',
    maxHp: 120,
    imageUrl: '/kids-arena/boss-lava.jpg',
    accentColor: '#f97316',
    winCoins: 85,
    winXp: 45,
  },
  {
    id: 'boss-shadow',
    name: 'שד הצללים',
    subtitle: 'אדון החשיכה',
    difficultyLabel: '🌑 אפל',
    maxHp: 140,
    imageUrl: '/kids-arena/boss-shadow.jpg',
    accentColor: '#a855f7',
    winCoins: 100,
    winXp: 52,
  },
  {
    id: 'boss-mech',
    name: 'מגה־רובוט X',
    subtitle: 'בוס העל הסופי',
    difficultyLabel: '👑 בוס על',
    maxHp: 160,
    imageUrl: '/kids-arena/boss-mech.jpg',
    accentColor: '#ef4444',
    winCoins: 130,
    winXp: 60,
  },
];

export const ARENA_POWERUPS: ArenaPowerUpDef[] = [
  {
    id: 'shield',
    name: 'מגן ברזל',
    icon: '🛡️',
    description: 'חוסם טעות אחת בקרב בלי לאבד לב!',
    shortEffect: 'מגן פעיל 🛡️',
    costCoins: 15,
    accentColor: '#38bdf8',
  },
  {
    id: 'freeze',
    name: 'הקפאת זמן',
    icon: '⏱️',
    description: 'מוסיף +20 שניות לשעון הקרב!',
    shortEffect: '+20 שניות ⏱️',
    costCoins: 20,
    accentColor: '#22d3ee',
  },
  {
    id: 'rage',
    name: 'שיקוי זעם',
    icon: '🔥',
    description: 'מכפיל ×2 את הנזק ב-2 התשובות הנכונות הבאות!',
    shortEffect: '×2 נזק 🔥',
    costCoins: 25,
    accentColor: '#f97316',
  },
];

export function getArenaHeroById(heroId?: string | null): ArenaHeroDef {
  return ARENA_HEROES.find((h) => h.id === heroId) || ARENA_HEROES[0];
}
