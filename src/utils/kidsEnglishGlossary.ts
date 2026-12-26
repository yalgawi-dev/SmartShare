'use client';

/**
 * Lightweight, instant (0ms, $0) Hebrew Pocket Glossary for Kids English Sentences (Grades 1–6).
 * Powers Duolingo-style Tap-to-Translate + Post-Answer Tutor Chips across ALL games (DRY!).
 */
const CORE_ENGLISH_GLOSSARY: Record<string, string> = {
  // Pronouns & Determiners
  i: 'אני',
  you: 'אתה / את',
  he: 'הוא',
  she: 'היא',
  it: 'זה (לחי/דומם)',
  we: 'אנחנו',
  they: 'הם / הן',
  my: 'שלי',
  your: 'שלך',
  his: 'שלו',
  her: 'שלה',
  our: 'שלנו',
  their: 'שלהם',
  this: 'הזה / הזאת',
  that: 'ההוא / ההיא',
  these: 'אלה',
  those: 'אלו (שם)',
  a: 'אחד / אחת',
  an: 'אחד / אחת',
  the: 'ה־',
  one: 'אחד / הספר ההוא',
  some: 'קצת / כמה',
  any: 'כלשהו / בכלל',
  many: 'הרבה (ספיר)',
  much: 'הרבה (לא ספיר)',
  every: 'כל',
  all: 'כל',

  // Comparison & Adjectives (huge for grade 5-6 grammar!)
  than: 'מאשר (השוואה)',
  good: 'טוב',
  better: 'טוב יותר',
  best: 'הכי טוב',
  bad: 'רע / גרוע',
  worse: 'גרוע יותר',
  worst: 'הכי גרוע',
  big: 'גדול',
  bigger: 'גדול יותר',
  biggest: 'הכי גדול',
  small: 'קטן',
  smaller: 'קטן יותר',
  smallest: 'הכי קטן',
  tall: 'גבוה',
  taller: 'גבוה יותר',
  tallest: 'הכי גבוה',
  short: 'נמוך / קצר',
  shorter: 'קצר יותר',
  fast: 'מהיר',
  faster: 'מהיר יותר',
  fastest: 'הכי מהיר',
  slow: 'איטי',
  old: 'ישן / מבוגר',
  older: 'מבוגר/ישן יותר',
  young: 'צעיר',
  new: 'חדש',
  happy: 'שמח',
  happier: 'שמח יותר',
  sad: 'עצוב',
  hot: 'חם',
  hotter: 'חם יותר',
  cold: 'קר',
  colder: 'קר יותר',
  nice: 'נחמד',
  beautiful: 'יפה',
  interesting: 'מעניין',
  important: 'חשוב',
  easy: 'קל',
  hard: 'קשה',
  strong: 'חזק',
  smart: 'חכם',
  more: 'יותר',
  most: 'הכי',
  very: 'מאוד',

  // Verbs (Be / Do / Have / Common Past & Present)
  am: 'הנני (עם I)',
  is: 'הוא / נמצא (יחיד)',
  are: 'הם / נמצאים (רבים)',
  was: 'היה / הייתה',
  were: 'היו',
  be: 'להיות',
  have: 'יש ל־',
  has: 'יש לו/לה',
  had: 'היה ל־',
  do: 'עושה / האם',
  does: 'עושה / האם (הוא/היא)',
  did: 'עשה / האם (עבר)',
  dont: 'לא',
  doesnt: 'לא (הוא/היא)',
  didnt: 'לא (בעבר)',
  can: 'יכול',
  cant: 'לא יכול',
  will: 'עתיד (י...)',
  go: 'ללכת',
  goes: 'הולך / הולכת',
  going: 'הולך עכשיו',
  went: 'הלך (בעבר)',
  play: 'לשחק',
  plays: 'משחק / משחקת',
  playing: 'משחק עכשיו',
  played: 'שיחק (בעבר)',
  eat: 'לאכול',
  eats: 'אוכל / אוכלת',
  eating: 'אוכל עכשיו',
  ate: 'אכל (בעבר)',
  drink: 'לשתות',
  read: 'לקרוא',
  reads: 'קורא / קוראת',
  reading: 'קורא עכשיו',
  write: 'לכתוב',
  wrote: 'כתב (בעבר)',
  see: 'לראות',
  saw: 'ראה (בעבר)',
  come: 'לבוא',
  came: 'בא (בעבר)',
  run: 'לרוץ',
  ran: 'רץ (בעבר)',
  swim: 'לשחות',
  walk: 'ללכת ברגל',
  sleep: 'לישון',
  study: 'ללמוד',
  studies: 'לומד / לומדת',
  learn: 'ללמוד',
  like: 'אוהב',
  likes: 'אוהב/ת',
  love: 'אוהב מאוד',
  want: 'רוצה',
  need: 'צריך',
  make: 'להכין / לעשות',
  made: 'הכין (בעבר)',
  take: 'לקחת',
  took: 'לקח (בעבר)',
  give: 'לתת',
  gave: 'נתן (בעבר)',
  buy: 'לקנות',
  bought: 'קנה (בעבר)',
  help: 'לעזור',
  live: 'לגור',
  lives: 'גר / גרה',
  work: 'לעבוד',
  speak: 'לדבר',
  watch: 'לצפות',
  watching: 'צופה עכשיו',
  listen: 'להקשיב',
  open: 'לפתוח',
  close: 'לסגור',
  visit: 'לבקר',
  visited: 'ביקר (בעבר)',

  // Time & Frequency Words (critical clues for tenses!)
  now: 'עכשיו (הווה ממושך)',
  today: 'היום',
  yesterday: 'אתמול (עבר!)',
  tomorrow: 'מחר (עתיד!)',
  last: 'שעבר (עבר!)',
  next: 'הבא (עתיד!)',
  ago: 'לפני... (עבר!)',
  always: 'תמיד',
  usually: 'בדרך כלל',
  often: 'לעיתים קרובות',
  sometimes: 'לפעמים',
  never: 'אף פעם לא',
  day: 'יום',
  week: 'שבוע',
  month: 'חודש',
  year: 'שנה',
  morning: 'בוקר',
  afternoon: 'אחר הצהריים',
  evening: 'ערב',
  night: 'לילה',
  sunday: 'יום ראשון',
  monday: 'יום שני',
  friday: 'יום שישי',
  saturday: 'שבת',

  // Prepositions & Connectors
  in: 'בתוך / ב־',
  on: 'על / ביום',
  at: 'ב־ (שעה/מקום)',
  under: 'מתחת ל־',
  behind: 'מאחורי',
  between: 'בין',
  near: 'ליד',
  with: 'עם',
  without: 'בלי',
  for: 'עבור / בשביל',
  to: 'אל / ל־',
  from: 'מ־',
  of: 'של',
  about: 'על / אודות',
  and: 'ו־',
  but: 'אבל',
  or: 'או',
  because: 'כי / בגלל ש־',
  if: 'אם',
  when: 'מתי / כאשר',
  where: 'איפה',
  what: 'מה',
  who: 'מי',
  why: 'למה',
  how: 'איך / כמה',

  // Everyday Nouns in Kids Sentences
  book: 'ספר',
  books: 'ספרים',
  school: 'בית ספר',
  class: 'כיתה',
  teacher: 'מורה',
  student: 'תלמיד',
  friend: 'חבר',
  friends: 'חברים',
  boy: 'ילד',
  girl: 'ילדה',
  child: 'ילד',
  children: 'ילדים',
  family: 'משפחה',
  mother: 'אמא',
  mom: 'אמא',
  father: 'אבא',
  dad: 'אבא',
  brother: 'אח',
  sister: 'אחות',
  home: 'בית',
  house: 'בית',
  room: 'חדר',
  table: 'שולחן',
  chair: 'כיסא',
  bed: 'מיטה',
  bag: 'תיק',
  pen: 'עט',
  pencil: 'עיפרון',
  dog: 'כלב',
  cat: 'חתול',
  bird: 'ציפור',
  fish: 'דג',
  lion: 'אריה',
  elephant: 'פיל',
  horse: 'סוס',
  water: 'מים',
  milk: 'חלב',
  apple: 'תפוח',
  apples: 'תפוחים',
  banana: 'בננה',
  bread: 'לחם',
  cake: 'עוגה',
  pizza: 'פיצה',
  food: 'אוכל',
  park: 'פארק',
  beach: 'חוף ים',
  city: 'עיר',
  car: 'מכונית',
  bus: 'אוטובוס',
  bike: 'אופניים',
  ball: 'כדור',
  football: 'כדורגל',
  soccer: 'כדורגל',
  game: 'משחק',
  movie: 'סרט',
  music: 'מוזיקה',
  homework: 'שיעורי בית',
  test: 'מבחן',
  sun: 'שמש',
  rain: 'גשם',
  tree: 'עץ',
  flower: 'פרח',
  time: 'זמן',
  money: 'כסף',
  box: 'קופסה',
  door: 'דלת',
  window: 'חלון',
  tel: 'תל',
  aviv: 'אביב',
  israel: 'ישראל',
  english: 'אנגלית',
  math: 'חשבון',
  footballer: 'כדורגלן',
  right: 'עכשיו / נכון',
  there: 'שם',
  here: 'כאן',
  very_good: 'טוב מאוד',
  no: 'לא',
  yes: 'כן',
  not: 'לא',
};

const TRIVIAL_SKIP_FOR_CHIPS = new Set(['a', 'an', 'the', 'i', 'is', 'am', 'are', 'to', 'of', 'in', 'on', 'at']);

/**
 * Looks up a clean Hebrew meaning for any English word (strips punctuation & handles simple plurals).
 */
export function lookupEnglishWordHe(rawWord: string): string | null {
  const clean = rawWord
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z]/g, '');
  if (!clean) return null;
  if (CORE_ENGLISH_GLOSSARY[clean]) return CORE_ENGLISH_GLOSSARY[clean];
  if (clean.endsWith('s') && CORE_ENGLISH_GLOSSARY[clean.slice(0, -1)]) {
    return CORE_ENGLISH_GLOSSARY[clean.slice(0, -1)];
  }
  if (clean.endsWith('es') && CORE_ENGLISH_GLOSSARY[clean.slice(0, -2)]) {
    return CORE_ENGLISH_GLOSSARY[clean.slice(0, -2)];
  }
  if (clean.endsWith('ed') && CORE_ENGLISH_GLOSSARY[clean.slice(0, -2)]) {
    return `${CORE_ENGLISH_GLOSSARY[clean.slice(0, -2)]} (עבר)`;
  }
  return null;
}

/**
 * Extracts up to 5 high-value English->Hebrew vocabulary chips from a completed sentence
 * so the child learns every key word in the sentence ("better = טוב יותר", "than = מאשר", "book = ספר")!
 */
export function extractSentenceTutorVocab(
  englishSentence: string,
  correctAnswer?: string
): Array<{ en: string; he: string; isAnswer?: boolean }> {
  const result: Array<{ en: string; he: string; isAnswer?: boolean }> = [];
  const seen = new Set<string>();

  if (correctAnswer) {
    const ansClean = correctAnswer.trim();
    const ansKey = ansClean.toLowerCase().replace(/[^a-z]/g, '');
    const ansHe = lookupEnglishWordHe(ansClean);
    if (ansHe && ansKey) {
      seen.add(ansKey);
      result.push({ en: ansClean, he: ansHe, isAnswer: true });
    }
  }

  const tokens = englishSentence.split(/\s+/);
  for (const tok of tokens) {
    if (result.length >= 5) break;
    const display = tok.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
    const key = display.toLowerCase().replace(/[^a-z]/g, '');
    if (!key || seen.has(key) || TRIVIAL_SKIP_FOR_CHIPS.has(key)) continue;
    const he = lookupEnglishWordHe(display);
    if (he) {
      seen.add(key);
      result.push({ en: display, he });
    }
  }

  return result;
}
