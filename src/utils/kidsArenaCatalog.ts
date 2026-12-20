export type ArenaRarity = 'common' | 'rare' | 'epic' | 'legendary';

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
}

export interface ArenaBossDef {
  id: string;
  name: string;
  subtitle: string;
  maxHp: number;
  imageUrl: string;
  accentColor: string;
  winCoins: number;
  winXp: number;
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
  },
  {
    id: 'hero-robo',
    name: 'רובו־סייבר',
    title: 'רובוט העתיד',
    rarity: 'rare',
    rarityLabel: 'נדיר',
    costCoins: 60,
    imageUrl: '/kids-arena/hero-robo.jpg',
    accentColor: '#22d3ee',
    glowColor: 'rgba(34, 211, 238, 0.5)',
    attackVerb: 'קרן לייזר 💠',
  },
  {
    id: 'hero-astro',
    name: 'אסטרו־קיד',
    title: 'כוכב הגלקסיה',
    rarity: 'rare',
    rarityLabel: 'נדיר',
    costCoins: 80,
    imageUrl: '/kids-arena/hero-astro.jpg',
    accentColor: '#a855f7',
    glowColor: 'rgba(168, 85, 247, 0.5)',
    attackVerb: 'כוכב שביט ☄️',
  },
  {
    id: 'hero-dragon',
    name: 'בלייז הדרקון',
    title: 'שליט האש',
    rarity: 'epic',
    rarityLabel: 'אפי',
    costCoins: 140,
    imageUrl: '/kids-arena/hero-dragon.jpg',
    accentColor: '#f97316',
    glowColor: 'rgba(249, 115, 22, 0.55)',
    attackVerb: 'להבת דרקון 🔥',
  },
  {
    id: 'hero-king',
    name: 'אביר הזהב',
    title: 'אגדת הזירה',
    rarity: 'legendary',
    rarityLabel: 'אגדי 👑',
    costCoins: 250,
    imageUrl: '/kids-arena/hero-king.jpg',
    accentColor: '#facc15',
    glowColor: 'rgba(250, 204, 21, 0.6)',
    attackVerb: 'מכת כוכב על 👑',
  },
];

export const ARENA_BOSSES: ArenaBossDef[] = [
  {
    id: 'boss-glitch',
    name: 'ד״ר גליץ׳',
    subtitle: 'מפלצת הקוד הסגולה',
    maxHp: 100,
    imageUrl: '/kids-arena/boss-glitch.jpg',
    accentColor: '#c084fc',
    winCoins: 40,
    winXp: 15,
  },
  {
    id: 'boss-frost',
    name: 'ענק הקרח',
    subtitle: 'שליט הקיפאון',
    maxHp: 100,
    imageUrl: '/kids-arena/boss-frost.jpg',
    accentColor: '#38bdf8',
    winCoins: 45,
    winXp: 15,
  },
];

export function getArenaHeroById(heroId?: string | null): ArenaHeroDef {
  return ARENA_HEROES.find((h) => h.id === heroId) || ARENA_HEROES[0];
}
