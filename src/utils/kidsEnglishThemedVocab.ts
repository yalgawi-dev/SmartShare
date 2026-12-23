'use client';

import type { CurriculumQuestion, CurriculumUnit } from './kidsStudyCurriculum';
import type { KidsStudyQuestion } from './kidsStudyEngine';
import { EXTRA_ENGLISH_VOCAB_TOPICS, EXTENDED_CORE_VOCAB } from './kidsEnglishExtendedVocab';
import { THEMED_VOCAB_EXPANSION_A } from './kidsEnglishThemedExpansionA';
import { THEMED_VOCAB_EXPANSION_B } from './kidsEnglishThemedExpansionB';

export interface ThemedVocabWord {
  en: string;
  he: string;
}

export interface EnglishVocabTopic {
  id: string; // matches CurriculumUnit.id so parents can pin it via `kidsFocusUnitIds`!
  icon: string;
  title: string;
  subtitle: string;
  words: ThemedVocabWord[];
}

/**
 * Single Source of Truth for 12 Rich Themed English Vocabulary Topics (240+ Everyday & School Words).
 * - Automatically surfaces as focusable Curriculum Units so parents can pin specific topics (`⭐ מומלץ`).
 * - Feeds BOTH the Battle Arena & Daily Brain Quest with bidirectional (EN↔HE) questions!
 */
const RAW_ENGLISH_VOCAB_TOPICS: EnglishVocabTopic[] = [
  {
    id: 'en_vocab_animals',
    icon: '🐾',
    title: 'אוצר מילים: חיות וטבע',
    subtitle: '20 מילים חיוניות על בעלי חיים, יער, ים והטבע',
    words: [
      { en: 'Elephant', he: 'פיל' }, { en: 'Dolphin', he: 'דולפין' }, { en: 'Eagle', he: 'נשר' },
      { en: 'Turtle', he: 'צב' }, { en: 'Wolf', he: 'זאב' }, { en: 'Butterfly', he: 'פרפר' },
      { en: 'Forest', he: 'יער' }, { en: 'Desert', he: 'מדבר' }, { en: 'Ocean', he: 'אוקיינוס' },
      { en: 'Island', he: 'אי' }, { en: 'Mountain', he: 'הר' }, { en: 'Jungle', he: 'ג׳ונגל' },
      { en: 'Feather', he: 'נוצה' }, { en: 'Wings', he: 'כנפיים' }, { en: 'Predator', he: 'טורף' },
      { en: 'Habitat', he: 'בית גידול' }, { en: 'Wildlife', he: 'חיות בר' }, { en: 'Species', he: 'מין / זן' },
      { en: 'Mammal', he: 'יונק' }, { en: 'Reptile', he: 'זוחל' },
    ],
  },
  {
    id: 'en_vocab_food',
    icon: '🍎',
    title: 'אוצר מילים: אוכל, מטבח ומסעדה',
    subtitle: '20 מילים שימושיות על ארוחות, טעמים ובישול',
    words: [
      { en: 'Breakfast', he: 'ארוחת בוקר' }, { en: 'Lunch', he: 'ארוחת צהריים' }, { en: 'Dinner', he: 'ארוחת ערב' },
      { en: 'Delicious', he: 'טעים מאוד' }, { en: 'Vegetable', he: 'ירק' }, { en: 'Strawberry', he: 'תות שדה' },
      { en: 'Cucumber', he: 'מלפפון' }, { en: 'Sandwich', he: 'כריך' }, { en: 'Recipe', he: 'מתכון' },
      { en: 'Ingredient', he: 'מרכיב' }, { en: 'Dessert', he: 'קינוח' }, { en: 'Hungry', he: 'רעב' },
      { en: 'Thirsty', he: 'צמא' }, { en: 'Waiter', he: 'מלצר' }, { en: 'Menu', he: 'תפריט' },
      { en: 'Spoon', he: 'כף' }, { en: 'Fork', he: 'מזלג' }, { en: 'Plate', he: 'צלחת' },
      { en: 'Flavor', he: 'טעם' }, { en: 'Healthy', he: 'בריא' },
    ],
  },
  {
    id: 'en_vocab_school',
    icon: '🏫',
    title: 'אוצר מילים: בית ספר ולימודים',
    subtitle: '20 מילים מהכיתה, שיעורי בית ומבחנים',
    words: [
      { en: 'Homework', he: 'שיעורי בית' }, { en: 'Notebook', he: 'מחברת' }, { en: 'Dictionary', he: 'מילון' },
      { en: 'Library', he: 'ספרייה' }, { en: 'Science', he: 'מדע' }, { en: 'History', he: 'היסטוריה' },
      { en: 'Geography', he: 'גאוגרפיה' }, { en: 'Principal', he: 'מנהל בית ספר' }, { en: 'Classmate', he: 'חבר לכיתה' },
      { en: 'Exam', he: 'מבחן' }, { en: 'Grade', he: 'ציון / כיתה' }, { en: 'Mistake', he: 'טעות' },
      { en: 'Answer', he: 'תשובה' }, { en: 'Question', he: 'שאלה' }, { en: 'Backpack', he: 'תיק גב' },
      { en: 'Ruler', he: 'סרגל' }, { en: 'Scissors', he: 'מספריים' }, { en: 'Subject', he: 'מקצוע לימוד' },
      { en: 'Schedule', he: 'מערכת שעות' }, { en: 'Experiment', he: 'ניסוי' },
    ],
  },
  {
    id: 'en_vocab_home',
    icon: '🏠',
    title: 'אוצר מילים: הבית והחדר שלי',
    subtitle: '20 מילים על חדרים, רהיטים וחפצים בבית',
    words: [
      { en: 'Kitchen', he: 'מטבח' }, { en: 'Bedroom', he: 'חדר שינה' }, { en: 'Bathroom', he: 'חדר רחצה' },
      { en: 'Balcony', he: 'מרפסת' }, { en: 'Blanket', he: 'שמיכה' }, { en: 'Pillow', he: 'כרית' },
      { en: 'Curtain', he: 'וילון' }, { en: 'Mirror', he: 'מראה' }, { en: 'Carpet', he: 'שטיח' },
      { en: 'Drawer', he: 'מגירה' }, { en: 'Shelf', he: 'מדף' }, { en: 'Fridge', he: 'מקרר' },
      { en: 'Oven', he: 'תנור' }, { en: 'Sofa', he: 'ספה' }, { en: 'Neighbor', he: 'שכן' },
      { en: 'Upstairs', he: 'בקומה העליונה' }, { en: 'Downstairs', he: 'בקומה התחתונה' }, { en: 'Furniture', he: 'רהיטים' },
      { en: 'Ceiling', he: 'תקרה' }, { en: 'Key', he: 'מפתח' },
    ],
  },
  {
    id: 'en_vocab_sports',
    icon: '⚽',
    title: 'אוצר מילים: ספורט, משחקים ותחביבים',
    subtitle: '20 מילים על תחרויות, ניצחון ואימונים',
    words: [
      { en: 'Champion', he: 'אלוף' }, { en: 'Trophy', he: 'גביע' }, { en: 'Stadium', he: 'אצטדיון' },
      { en: 'Practice', he: 'אימון / לתרגל' }, { en: 'Coach', he: 'מאמן' }, { en: 'Team', he: 'קבוצה' },
      { en: 'Score', he: 'תוצאה / ניקוד' }, { en: 'Goal', he: 'שער / מטרה' }, { en: 'Victory', he: 'ניצחון' },
      { en: 'Defeat', he: 'הפסד / תבוסה' }, { en: 'Swimming', he: 'שחייה' }, { en: 'Cycling', he: 'רכיבה על אופניים' },
      { en: 'Climbing', he: 'טיפוס' }, { en: 'Guitar', he: 'גיטרה' }, { en: 'Painting', he: 'ציור' },
      { en: 'Chess', he: 'שחמט' }, { en: 'Tournament', he: 'טורניר' }, { en: 'Athlete', he: 'ספורטאי' },
      { en: 'Energy', he: 'אנרגיה' }, { en: 'Challenge', he: 'אתגר' },
    ],
  },
  {
    id: 'en_vocab_travel',
    icon: '✈️',
    title: 'אוצר מילים: תחבורה, טיולים וחו״ל',
    subtitle: '20 מילים לטיסות, ניווט והרפתקאות בעולם',
    words: [
      { en: 'Airport', he: 'שדה תעופה' }, { en: 'Passport', he: 'דרכון' }, { en: 'Suitcase', he: 'מזוודה' },
      { en: 'Ticket', he: 'כרטיס' }, { en: 'Flight', he: 'טיסה' }, { en: 'Station', he: 'תחנה' },
      { en: 'Bridge', he: 'גשר' }, { en: 'Highway', he: 'כביש מהיר' }, { en: 'Traffic', he: 'תנועה / פקק' },
      { en: 'Compass', he: 'מצפן' }, { en: 'Map', he: 'מפה' }, { en: 'Adventure', he: 'הרפתקה' },
      { en: 'Destination', he: 'יעד' }, { en: 'Tourist', he: 'תייר' }, { en: 'Hotel', he: 'בית מלון' },
      { en: 'Luggage', he: 'כבודה / מזוודות' }, { en: 'Departure', he: 'המראה / יציאה' }, { en: 'Arrival', he: 'נחיתה / הגעה' },
      { en: 'Journey', he: 'מסע' }, { en: 'Explore', he: 'לחקור / לגלות' },
    ],
  },
  {
    id: 'en_vocab_body_health',
    icon: '🩺',
    title: 'אוצר מילים: גוף האדם ובריאות',
    subtitle: '20 מילים על איברי הגוף, רופא ובריאות',
    words: [
      { en: 'Stomach', he: 'בטן / קיבה' }, { en: 'Shoulder', he: 'כתף' }, { en: 'Elbow', he: 'מרפק' },
      { en: 'Knee', he: 'ברך' }, { en: 'Finger', he: 'אצבע' }, { en: 'Muscle', he: 'שריר' },
      { en: 'Heart', he: 'לב' }, { en: 'Brain', he: 'מוח' }, { en: 'Fever', he: 'חום גוף' },
      { en: 'Headache', he: 'כאב ראש' }, { en: 'Medicine', he: 'תרופה' }, { en: 'Pharmacy', he: 'בית מרקחת' },
      { en: 'Dentist', he: 'רופא שיניים' }, { en: 'Exercise', he: 'פעילות גופנית' }, { en: 'Vitamin', he: 'ויטמין' },
      { en: 'Breathe', he: 'לנשום' }, { en: 'Strong', he: 'חזק' }, { en: 'Injury', he: 'פציעה' },
      { en: 'Clinic', he: 'מרפאה' }, { en: 'Recovery', he: 'החלמה' },
    ],
  },
  {
    id: 'en_vocab_clothes',
    icon: '👕',
    title: 'אוצר מילים: בגדים, אופנה וקניות',
    subtitle: '20 מילים לקניון, לבוש, מחירים והנחות',
    words: [
      { en: 'Jacket', he: 'ז׳קט / מעיל' }, { en: 'Sweater', he: 'סוודר' }, { en: 'Sneakers', he: 'נעלי ספורט' },
      { en: 'Trousers', he: 'מכנסיים' }, { en: 'Pocket', he: 'כיס' }, { en: 'Zipper', he: 'רוכסן' },
      { en: 'Hat', he: 'כובע' }, { en: 'Scarf', he: 'צעיף' }, { en: 'Gloves', he: 'כפפות' },
      { en: 'Sunglasses', he: 'משקפי שמש' }, { en: 'Expensive', he: 'יקר' }, { en: 'Cheap', he: 'זול' },
      { en: 'Discount', he: 'הנחה' }, { en: 'Receipt', he: 'קבלה' }, { en: 'Customer', he: 'לקוח' },
      { en: 'Cashier', he: 'קופאי' }, { en: 'Size', he: 'מידה' }, { en: 'Cotton', he: 'כותנה' },
      { en: 'Comfortable', he: 'נוח' }, { en: 'Uniform', he: 'מדים / תלבושת' },
    ],
  },
  {
    id: 'en_vocab_tech',
    icon: '💻',
    title: 'אוצר מילים: טכנולוגיה, מחשבים וגיימינג',
    subtitle: '20 מילים מהעולם הדיגיטלי, אפליקציות ורובוטיקה',
    words: [
      { en: 'Keyboard', he: 'מקלדת' }, { en: 'Screen', he: 'מסך' }, { en: 'Battery', he: 'סוללה' },
      { en: 'Password', he: 'סיסמה' }, { en: 'Download', he: 'להוריד קובץ' }, { en: 'Upload', he: 'להעלות קובץ' },
      { en: 'Website', he: 'אתר אינטרנט' }, { en: 'Message', he: 'הודעה' }, { en: 'Software', he: 'תוכנה' },
      { en: 'Hardware', he: 'חומרה' }, { en: 'Wireless', he: 'אלחוטי' }, { en: 'Robot', he: 'רובוט' },
      { en: 'Satellite', he: 'לוויין' }, { en: 'Algorithm', he: 'אלגוריתם' }, { en: 'Device', he: 'מכשיר' },
      { en: 'Charger', he: 'מטען' }, { en: 'Signal', he: 'אות / קליטה' }, { en: 'Notification', he: 'התראה' },
      { en: 'Update', he: 'עדכון' }, { en: 'Invent', he: 'להמציא' },
    ],
  },
  {
    id: 'en_vocab_feelings',
    icon: '😊',
    title: 'אוצר מילים: רגשות, אופי ותכונות',
    subtitle: '20 מילים לתאר רגשות ותכונות אישיות',
    words: [
      { en: 'Excited', he: 'נרגש' }, { en: 'Nervous', he: 'לחוץ / עצבני' }, { en: 'Proud', he: 'גאה' },
      { en: 'Curious', he: 'סקרן' }, { en: 'Confident', he: 'בטוח בעצמו' }, { en: 'Patient', he: 'סבלני' },
      { en: 'Generous', he: 'נדיב' }, { en: 'Honest', he: 'כן / ישר' }, { en: 'Brave', he: 'אמיץ' },
      { en: 'Polite', he: 'מנומס' }, { en: 'Grateful', he: 'אסיר תודה' }, { en: 'Disappointed', he: 'מאוכזב' },
      { en: 'Surprised', he: 'מופתע' }, { en: 'Jealous', he: 'קנאי' }, { en: 'Cheerful', he: 'עליז / שמח' },
      { en: 'Calm', he: 'רגוע' }, { en: 'Responsible', he: 'אחראי' }, { en: 'Creative', he: 'יצירתי' },
      { en: 'Determined', he: 'נחוש' }, { en: 'Friendly', he: 'ידידותי' },
    ],
  },
  {
    id: 'en_vocab_weather_time',
    icon: '🌦️',
    title: 'אוצר מילים: מזג אוויר, עונות וזמן',
    subtitle: '20 מילים על תחזית, תופעות טבע ומושגי זמן',
    words: [
      { en: 'Forecast', he: 'תחזית מזג אוויר' }, { en: 'Lightning', he: 'ברק' }, { en: 'Thunder', he: 'רעם' },
      { en: 'Breeze', he: 'רוח קלה' }, { en: 'Drought', he: 'בצורת' }, { en: 'Flood', he: 'שיטפון' },
      { en: 'Freezing', he: 'קפוא' }, { en: 'Humid', he: 'לח' }, { en: 'Sunshine', he: 'אור שמש' },
      { en: 'Rainbow', he: 'קשת בענן' }, { en: 'Season', he: 'עונה' }, { en: 'Autumn', he: 'סתיו' },
      { en: 'Spring', he: 'אביב' }, { en: 'Century', he: 'מאה שנה' }, { en: 'Midnight', he: 'חצות' },
      { en: 'Afternoon', he: 'אחר הצהריים' }, { en: 'Tomorrow', he: 'מחר' }, { en: 'Yesterday', he: 'אתמול' },
      { en: 'Immediately', he: 'מיד' }, { en: 'Forever', he: 'לנצח' },
    ],
  },
  {
    id: 'en_vocab_jobs',
    icon: '💼',
    title: 'אוצר מילים: מקצועות ועולם העבודה',
    subtitle: '20 מקצועות חשובים ומעניינים באנגלית',
    words: [
      { en: 'Architect', he: 'אדריכל' }, { en: 'Engineer', he: 'מהנדס' }, { en: 'Pilot', he: 'טייס' },
      { en: 'Firefighter', he: 'כבאי' }, { en: 'Scientist', he: 'מדען' }, { en: 'Lawyer', he: 'עורך דין' },
      { en: 'Chef', he: 'שף / טבח' }, { en: 'Musician', he: 'מוזיקאי' }, { en: 'Photographer', he: 'צלם' },
      { en: 'Journalist', he: 'עיתונאי' }, { en: 'Astronaut', he: 'אסטרונאוט' }, { en: 'Veterinarian', he: 'וטרינר' },
      { en: 'Carpenter', he: 'נגר' }, { en: 'Electrician', he: 'חשמלאי' }, { en: 'Manager', he: 'מנהל' },
      { en: 'Designer', he: 'מעצב' }, { en: 'Inventor', he: 'ממציא' }, { en: 'Surgeon', he: 'מנתח (רופא)' },
      { en: 'Detective', he: 'בלש' }, { en: 'Volunteer', he: 'מתנדב' },
    ],
  },
  ...EXTRA_ENGLISH_VOCAB_TOPICS,
];

const ALL_THEMED_EXPANSIONS: Record<string, Array<[string, string]>> = {
  ...THEMED_VOCAB_EXPANSION_A,
  ...THEMED_VOCAB_EXPANSION_B,
};

/**
 * Single Source of Truth for 16 Rich Themed English Vocabulary Topics (100+ unique words per topic = 1,800+ words!).
 * Automatically deduplicates case-insensitively and updates each topic's subtitle with its exact word count.
 */
export const ENGLISH_VOCAB_TOPICS: EnglishVocabTopic[] = RAW_ENGLISH_VOCAB_TOPICS.map((topic) => {
  const seen = new Set<string>();
  const merged: ThemedVocabWord[] = [];
  for (const w of topic.words) {
    const key = w.en.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(w);
  }
  const extraTuples = ALL_THEMED_EXPANSIONS[topic.id] || [];
  for (const [en, he] of extraTuples) {
    const key = en.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push({ en: en.trim(), he: he.trim() });
  }
  const dynamicSubtitle = topic.subtitle.replace(/^\d+/, String(merged.length));
  return {
    ...topic,
    subtitle: dynamicSubtitle,
    words: merged,
  };
});

/**
 * Finds a missed English word across all 16 themed topics + extended core banks
 * and generates a targeted Duolingo-style reinforcement question (`🔁 חיזוק`).
 */
export function generateWeakWordReinforcementQuestion(
  weakWords: string[],
  avoidPrompts: Set<string>,
  difficulty = 2
): KidsStudyQuestion | null {
  if (!Array.isArray(weakWords) || weakWords.length === 0) return null;
  const allEntries: ThemedVocabWord[] = [];
  const seen = new Set<string>();
  for (const t of ENGLISH_VOCAB_TOPICS) {
    for (const w of t.words) {
      const k = w.en.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        allEntries.push(w);
      }
    }
  }
  for (const list of Object.values(EXTENDED_CORE_VOCAB)) {
    for (const w of list) {
      const k = w.en.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        allEntries.push(w);
      }
    }
  }

  for (const raw of shuffleArr(weakWords)) {
    const needle = String(raw || '').trim().toLowerCase();
    if (!needle) continue;
    const found = allEntries.find((e) => e.en.toLowerCase() === needle);
    if (!found) continue;

    const enToHe = Math.random() < 0.6;
    const prompt = enToHe
      ? `🔁 חיזוק: מה הפירוש של "${found.en}"?`
      : `🔁 חיזוק: איך אומרים "${found.he}" באנגלית?`;
    if (avoidPrompts.has(prompt)) continue;

    const distractors = shuffleArr(allEntries.filter((w) => w.en !== found.en && w.he !== found.he))
      .slice(0, 3)
      .map((w) => (enToHe ? w.he : w.en));
    const answer = enToHe ? found.he : found.en;
    const mixed = shuffleArr([answer, ...distractors]);

    return {
      id: `eng_weak_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      subject: 'english',
      prompt,
      options: mixed,
      correctIndex: mixed.indexOf(answer),
      explanation: `🔁 חיזוק מילה: ${found.en} = ${found.he}.`,
      difficulty,
    };
  }
  return null;
}

function shuffleArr<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates a fresh bidirectional (EN->HE or HE->EN) question from ALL themed topics,
 * or strictly prioritized from parent-pinned `focusUnitIds`!
 */
export function generateThemedVocabQuestion(
  avoidPrompts: Set<string>,
  focusUnitIds?: string[],
  difficulty = 2
): KidsStudyQuestion | null {
  const pinnedTopics =
    Array.isArray(focusUnitIds) && focusUnitIds.length > 0
      ? ENGLISH_VOCAB_TOPICS.filter((t) => focusUnitIds.includes(t.id))
      : [];

  const targetTopics = pinnedTopics.length > 0 ? pinnedTopics : ENGLISH_VOCAB_TOPICS;
  const chosenTopic = targetTopics[Math.floor(Math.random() * targetTopics.length)];
  if (!chosenTopic || chosenTopic.words.length < 4) return null;

  for (const entry of shuffleArr(chosenTopic.words)) {
    const enToHe = Math.random() < 0.55;
    const prompt = enToHe
      ? `${chosenTopic.icon} מה הפירוש של "${entry.en}"?`
      : `${chosenTopic.icon} איך אומרים "${entry.he}" באנגלית?`;
    if (avoidPrompts.has(prompt)) continue;

    const distractors = shuffleArr(chosenTopic.words.filter((w) => w.en !== entry.en && w.he !== entry.he))
      .slice(0, 3)
      .map((w) => (enToHe ? w.he : w.en));
    const answer = enToHe ? entry.he : entry.en;
    const mixed = shuffleArr([answer, ...distractors]);

    return {
      id: `eng_topic_${chosenTopic.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      subject: 'english',
      prompt,
      options: mixed,
      correctIndex: mixed.indexOf(answer),
      explanation: `${entry.en} = ${entry.he} (${chosenTopic.title.replace('אוצר מילים: ', '')}).`,
      difficulty,
    };
  }
  return null;
}

/**
 * Automatically builds 12 interactive Curriculum Units (Mini-Lesson flashcards + 6 quiz questions each)
 * from `ENGLISH_VOCAB_TOPICS` so parents can browse & pin any vocabulary topic via `kidsFocusUnitIds`!
 */
export function buildThemedEnglishCurriculumUnits(): CurriculumUnit[] {
  return ENGLISH_VOCAB_TOPICS.map((topic) => {
    const examples = topic.words.slice(0, 10).map((w) => `${w.en} = ${w.he}`);
    const extraWords = topic.words.slice(10).map((w) => `${w.en} (${w.he})`).join(' • ');
    const questions: CurriculumQuestion[] = topic.words.slice(0, 8).map((word, idx) => {
      const enToHe = idx % 2 === 0;
      const others = topic.words.filter((w) => w.en !== word.en);
      // Deterministic distractor spread (stable across SSR/hydration!)
      const d1 = others[(idx * 3 + 1) % others.length];
      const d2 = others[(idx * 3 + 5) % others.length];
      const d3 = others[(idx * 3 + 9) % others.length];
      const answer = enToHe ? word.he : word.en;
      const rawOpts = [
        answer,
        enToHe ? d1.he : d1.en,
        enToHe ? d2.he : d2.en,
        enToHe ? d3.he : d3.en,
      ];
      // Deterministic rotation so correctIndex varies (0..3)
      const shift = idx % 4;
      const rotated: [string, string, string, string] = [
        rawOpts[(0 + shift) % 4],
        rawOpts[(1 + shift) % 4],
        rawOpts[(2 + shift) % 4],
        rawOpts[(3 + shift) % 4],
      ];
      return {
        prompt: enToHe
          ? `מה הפירוש של המילה "${word.en}"?`
          : `איך אומרים "${word.he}" באנגלית?`,
        options: rotated,
        correctIndex: rotated.indexOf(answer),
        hint: `רמז: המילה שייכת לנושא ${topic.title.replace('אוצר מילים: ', '')} (${topic.icon}).`,
        explanation: `${word.en} = ${word.he}.`,
      };
    });

    return {
      id: topic.id,
      category: 'english',
      icon: topic.icon,
      title: topic.title,
      subtitle: topic.subtitle,
      summaryBullets: [
        `נושא זה כולל ${topic.words.length} מילים חשובות באנגלית שמתורגלות גם בזירת הקרב ובאתגר היומי!`,
        `עוד מילים בנושא: ${extraWords}`,
      ],
      examples,
      questions,
    };
  });
}
