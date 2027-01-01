'use client';

import { buildThemedEnglishCurriculumUnits } from './kidsEnglishThemedVocab';

/**
 * Modular Apple Swift Playgrounds / Duolingo Curriculum Engine (Rule 6, 8, 13).
 * Each unit has:
 * - A skippable 30-second visual Mini-Lesson card (rules + examples)
 * - 5 focused questions with a live "💡 טיפ" (general rule hint that teaches without spoiling!)
 * - 90%+ mastery unlocks a 1-time 🧰 Treasure Chest (+15 ⭐ + 🔑 Golden Key + 🏅 Mastery Badge)
 */

export type CurriculumCategory = 'english' | 'hebrew' | 'math' | 'general';

export interface CurriculumQuestion {
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  hint: string;
  explanation: string;
}

export interface CurriculumUnit {
  id: string;
  category: CurriculumCategory;
  icon: string;
  title: string;
  subtitle: string;
  summaryBullets: string[];
  examples: string[];
  questions: CurriculumQuestion[];
}

export const CURRICULUM_CATEGORY_META: Record<CurriculumCategory, { label: string; icon: string; color: string }> = {
  english: { label: 'אנגלית ודקדוק', icon: '🇬🇧', color: '#2563eb' },
  hebrew: { label: 'עברית ולשון', icon: '📖', color: '#7c3aed' },
  math: { label: 'מתמטיקה', icon: '🔢', color: '#059669' },
  general: { label: 'ידע כללי', icon: '🌍', color: '#ea580c' },
};

export const CURRICULUM_UNITS: CurriculumUnit[] = [
  // ── ENGLISH GRAMMAR & TENSES ──
  {
    id: 'en_to_be',
    category: 'english',
    icon: '🇬🇧',
    title: 'פועל To Be (am / is / are)',
    subtitle: 'הבסיס הכי חשוב באנגלית — מתי שמים am, is או are',
    summaryBullets: [
      'בפועל To Be בהווה: עם I (אני) משתמשים ב-am (I am).',
      'עם יחיד — He / She / It (או שם של אדם/חפץ אחד) משתמשים ב-is.',
      'עם רבים — We / You / They (או שני שמות ויותר) משתמשים ב-are.',
    ],
    examples: [
      'I am happy. (אני שמח)',
      'She is my sister. (היא אחותי)',
      'They are in class. (הם בכיתה)',
    ],
    questions: [
      {
        prompt: 'השלם: "I ___ ready for the game!"',
        options: ['am', 'is', 'are', 'be'],
        correctIndex: 0,
        hint: 'כלל To Be (הווה): [[I]] → am | He / She / It → is | You / We / They → are. במשפט הזה הנושא הוא [[I]]!',
        explanation: 'בפועל To Be בהווה, עם I משתמשים ב-am (I am).',
      },
      {
        prompt: 'השלם: "Dan ___ a very good football player."',
        options: ['am', 'is', 'are', 'have'],
        correctIndex: 1,
        hint: 'כלל To Be (הווה): I → am | [[He]] / She / It → is | You / We / They → are. דן הוא ילד אחד = [[He]]!',
        explanation: 'Dan = He (יחיד), לכן משתמשים ב-is.',
      },
      {
        prompt: 'השלם: "My friends ___ at the park right now."',
        options: ['am', 'is', 'are', 'was'],
        correctIndex: 2,
        hint: 'כלל To Be (הווה): I → am | He / She / It → is | You / We / [[They]] → are. המילה friends ברבים = [[They]]!',
        explanation: 'My friends = They (רבים), לכן משתמשים ב-are.',
      },
      {
        prompt: 'שאלה: "___ the dog hungry?"',
        options: ['Am', 'Are', 'Is', 'Do'],
        correctIndex: 2,
        hint: 'כלל To Be (הווה): I → am | He / She / [[It]] → is | You / We / They → are. The dog (בעל חיים אחד) = [[It]]!',
        explanation: 'The dog = It (יחיד), לכן שואלים ב-Is (Is the dog...?).',
      },
      {
        prompt: 'שלילה: "We ___ tired today."',
        options: ['isn\'t', 'aren\'t', 'am not', 'doesn\'t'],
        correctIndex: 1,
        hint: 'כלל שלילה ב-To Be: I → am not | He / She / It → isn\'t | You / [[We]] / They → aren\'t. הנושא כאן הוא [[We]]!',
        explanation: 'עם We משתמשים ב-are, והשלילה היא aren\'t (are not).',
      },
    ],
  },
  {
    id: 'en_have_has',
    category: 'english',
    icon: '🎒',
    title: 'שייכות: Have / Has',
    subtitle: 'איך אומרים ״יש לי / יש לו״ בלי להתבלבל אף פעם',
    summaryBullets: [
      'לציון שייכות ("יש לי/לנו") עם I / You / We / They (ורבים) משתמשים ב-have.',
      'לציון שייכות ("יש לו/לה") עם He / She / It (ויחיד) משתמשים ב-has.',
      'טיפ לזכור: has נגמר ב-s — בדיוק כמו הפעלים של He/She/It!',
    ],
    examples: [
      'I have a blue bike. (יש לי אופניים כחולים)',
      'He has a cute dog. (יש לו כלב חמוד)',
      'They have homework today. (יש להם שיעורי בית)',
    ],
    questions: [
      {
        prompt: 'השלם: "She ___ a new phone."',
        options: ['have', 'has', 'is', 'are'],
        correctIndex: 1,
        hint: 'כלל Have / Has: I / You / We / They → have | He / [[She]] / It → has. במשפט הזה הנושא הוא [[She]]!',
        explanation: 'לציון שייכות ("יש לה") עם He / She / It משתמשים ב-has.',
      },
      {
        prompt: 'השלם: "We ___ a big test next week."',
        options: ['has', 'have', 'is', 'am'],
        correctIndex: 1,
        hint: 'כלל Have / Has: I / You / [[We]] / They → have | He / She / It → has. הנושא כאן הוא [[We]]!',
        explanation: 'עם We משתמשים ב-have (We have).',
      },
      {
        prompt: 'השלם: "My brother ___ football practice at 17:00."',
        options: ['have', 'has', 'are', 'am'],
        correctIndex: 1,
        hint: 'כלל Have / Has: I / You / We / They → have | [[He]] / She / It → has. My brother (אח אחד) = [[He]]!',
        explanation: 'My brother = He, לכן משתמשים ב-has.',
      },
      {
        prompt: 'השלם: "I ___ two sisters."',
        options: ['has', 'have', 'is', 'are'],
        correctIndex: 1,
        hint: 'כלל Have / Has: [[I]] / You / We / They → have | He / She / It → has. למרות ש-[[I]] יחיד, הוא תמיד הולך עם have!',
        explanation: 'לציון שייכות ("יש לי") עם I משתמשים ב-have (I have).',
      },
      {
        prompt: 'השלם: "Tom and Noa ___ a great idea!"',
        options: ['has', 'have', 'is', 'was'],
        correctIndex: 1,
        hint: 'כלל Have / Has: I / You / We / [[They]] → have | He / She / It → has. תום ונועה הם שניים יחד = [[They]]!',
        explanation: 'Tom and Noa = They (רבים), לכן משתמשים ב-have.',
      },
    ],
  },
  {
    id: 'en_present_simple',
    category: 'english',
    icon: '⏰',
    title: 'Present Simple (הווה פשוט)',
    subtitle: 'הרגלים, שגרה ועובדות — מתי מוסיפים s ומתי do / does',
    summaryBullets: [
      'משתמשים ב-Present Simple להרגלים ושגרה (every day, always, usually).',
      'עם He / She / It מוסיפים לפועל s או es (plays, goes, watches).',
      'בשאלה ושלילה: עם I/You/We/They → do / don\'t; עם He/She/It → does / doesn\'t (והפועל חוזר לבסיס בלי s!).',
    ],
    examples: [
      'He plays basketball every Sunday.',
      'Does she like pizza?',
      'They don\'t watch TV in the morning.',
    ],
    questions: [
      {
        prompt: 'השלם: "Itai ___ football every Tuesday."',
        options: ['play', 'plays', 'playing', 'is play'],
        correctIndex: 1,
        hint: 'כלל Present Simple (הרגל קבוע — [[every Tuesday]]): עם [[He]] / She / It מוסיפים [[-s]] לפועל | עם I / You / We / They משאירים רגיל. איתי = [[He]]!',
        explanation: 'עם He/She/It ב-Present Simple מוסיפים s → plays.',
      },
      {
        prompt: 'שאלה: "___ she live in Israel?"',
        options: ['Do', 'Does', 'Is', 'Has'],
        correctIndex: 1,
        hint: 'כלל שאלה ב-Present Simple: I / You / We / They → Do | He / [[She]] / It → Does. הנושא כאן הוא [[she]]!',
        explanation: 'בשאלת Present Simple עם she פותחים ב-Does.',
      },
      {
        prompt: 'שלילה: "He ___ eat broccoli."',
        options: ['don\'t', 'doesn\'t', 'isn\'t', 'hasn\'t'],
        correctIndex: 1,
        hint: 'כלל שלילה ב-Present Simple: I / You / We / They → don\'t | [[He]] / She / It → doesn\'t. הנושא כאן הוא [[He]]!',
        explanation: 'עם He השלילה ב-Present Simple היא doesn\'t + פועל בסיס.',
      },
      {
        prompt: 'השלם: "She doesn\'t ___ to school by bus."',
        options: ['goes', 'go', 'going', 'went'],
        correctIndex: 1,
        hint: 'חוק הזהב של [[doesn\'t / does]]: ברגע ש-[[doesn\'t]] כבר לקח את ה-s, הפועל שאחריו חייב לחזור לצורת מקור [[V1]] (בלי s ובלי es)!',
        explanation: 'אחרי doesn\'t הפועל תמיד חוזר לצורת הבסיס בלי s → go!',
      },
      {
        prompt: 'השלם: "We usually ___ homework after lunch."',
        options: ['does', 'do', 'doing', 'is doing'],
        correctIndex: 1,
        hint: 'כלל Present Simple ([[usually]]): עם I / You / [[We]] / They הפועל נשאר רגיל בלי s | רק עם He / She / It מוסיפים s!',
        explanation: 'עם I/You/We/They הפועל נשאר בצורת הבסיס → do.',
      },
    ],
  },
  {
    id: 'en_present_prog',
    category: 'english',
    icon: '🏃',
    title: 'Present Progressive (הווה ממושך)',
    subtitle: 'מה שקורה ממש ברגע זה (now, right now, Look!)',
    summaryBullets: [
      'הנוסחה הקבועה: am / is / are + פועל עם ing.',
      'מילות רמז: now, right now, at the moment, Look!, Listen!.',
      'לעולם לא שוכחים את פועל ה-To Be לפני ה-ing!',
    ],
    examples: [
      'I am reading a book right now.',
      'Look! The dog is running!',
      'They are playing Roblox at the moment.',
    ],
    questions: [
      {
        prompt: 'השלם: "Look! It ___ outside right now."',
        options: ['rains', 'rain', 'is raining', 'raining'],
        correctIndex: 2,
        hint: 'כלל Present Progressive ([[Look! / right now]] = קורה ממש עכשיו): תמיד [[To Be + V-ing]]! ועם He / She / [[It]] → [[is]] + V-ing.',
        explanation: 'הווה ממושך עם It דורש is + V-ing → is raining.',
      },
      {
        prompt: 'השלם: "They ___ playing a game at the moment."',
        options: ['is', 'am', 'are', 'do'],
        correctIndex: 2,
        hint: 'כלל Present Progressive: I → am | He / She / It → is | You / We / [[They]] → are (תמיד לפני V-ing). הנושא כאן הוא [[They]]!',
        explanation: 'עם They משתמשים ב-are + V-ing (are playing).',
      },
      {
        prompt: 'השלם: "Listen! The teacher ___."',
        options: ['talks', 'is talking', 'talking', 'talk'],
        correctIndex: 1,
        hint: 'כלל Present Progressive ([[Listen!]] = קורה עכשיו): חייבים [[To Be + V-ing]]! The teacher = יחיד ([[He / She]]) → [[is]] + V-ing.',
        explanation: 'The teacher (יחיד) + קורה עכשיו → is talking.',
      },
      {
        prompt: 'השלם: "I ___ studying English now."',
        options: ['is', 'are', 'am', 'have'],
        correctIndex: 2,
        hint: 'כלל Present Progressive: [[I]] → am | He / She / It → is | You / We / They → are (לפני V-ing). הנושא כאן הוא [[I]]!',
        explanation: 'עם I תמיד משתמשים ב-am → I am studying.',
      },
      {
        prompt: 'שאלה: "___ you watching this movie right now?"',
        options: ['Do', 'Does', 'Are', 'Is'],
        correctIndex: 2,
        hint: 'כלל שאלה ב-Present Progressive ([[watching + right now]]): פותחים ב-To Be! I → Am | He/She/It → Is | [[You]] / We / They → Are.',
        explanation: 'בשאלת Present Progressive עם you מתחילים ב-Are.',
      },
    ],
  },
  {
    id: 'en_past_future',
    category: 'english',
    icon: '⏳',
    title: 'Past Simple & Future (עבר ועתיד)',
    subtitle: 'איך מספרים מה היה אתמול ומה יקרה מחר',
    summaryBullets: [
      'בעבר (yesterday, last week) משתמשים ב-V2 (למשל played, went, saw, ate).',
      'בשלילה ושאלה בעבר משתמשים ב-did / didn\'t + פועל בסיס V1 (למשל didn\'t go)!',
      'בעתיד (tomorrow, next week) משתמשים ב-will + V1 או be going to + V1.',
    ],
    examples: [
      'Yesterday we went to the beach.',
      'She didn\'t see the message.',
      'Tomorrow I will call you.',
    ],
    questions: [
      {
        prompt: 'השלם: "Yesterday I ___ to the mall."',
        options: ['go', 'went', 'going', 'will go'],
        correctIndex: 1,
        hint: 'כלל Past Simple ([[Yesterday]] = אתמול): במשפט חיובי בעבר עוברים ל-[[V2]] (צורת עבר). הפועל go הוא יוצא דופן בעבר!',
        explanation: 'צורת העבר (V2) של go היא went.',
      },
      {
        prompt: 'שלילה בעבר: "He didn\'t ___ his keys."',
        options: ['found', 'finds', 'find', 'finding'],
        correctIndex: 2,
        hint: 'חוק הזהב בעבר: ברגע שיש [[didn\'t]] או [[Did]] במשפט, הפועל שאחריו תמיד חוזר לצורת המקור [[V1]] (לא צורת עבר ולא s)!',
        explanation: 'אחרי didn\'t הפועל חוזר לבסיס → find.',
      },
      {
        prompt: 'השלם: "Tomorrow we ___ visit grandma."',
        options: ['will', 'did', 'were', 'has'],
        correctIndex: 0,
        hint: 'כלל Future Simple ([[Tomorrow]] = מחר): לעתיד משתמשים ב-[[will]] + פועל מקור (V1) לכל הגופים (I/He/She/We/They)!',
        explanation: 'לעתיד פשוט משתמשים ב-will + V1 (will visit).',
      },
      {
        prompt: 'שאלה בעבר: "___ you watch the game last night?"',
        options: ['Do', 'Does', 'Did', 'Will'],
        correctIndex: 2,
        hint: 'כלל שאלה בעבר ([[last night]] = אתמול בלילה): לכל הגופים (I/You/He/She/We/They) פותחים שאלה בעבר ב-[[Did]] + פועל מקור!',
        explanation: 'שאלה בעבר עם פועל רגיל מתחילה ב-Did.',
      },
      {
        prompt: 'השלם: "Last week she ___ a new notebook."',
        options: ['buy', 'buys', 'bought', 'buying'],
        correctIndex: 2,
        hint: 'כלל Past Simple ([[Last week]] = שבוע שעבר): במשפט חיובי בעבר עוברים ל-[[V2]] (צורת עבר). הפועל buy יוצא דופן בעבר!',
        explanation: 'צורת העבר של buy היא bought.',
      },
    ],
  },
  {
    id: 'en_vocab_daily',
    category: 'english',
    icon: '🔤',
    title: 'אוצר מילים באנגלית — יומיום ובית ספר',
    subtitle: 'מילים שימושיות שכל תלמיד חייב להכיר בשליפה',
    summaryBullets: [
      'Library = ספרייה | Breakfast = ארוחת בוקר | Tomorrow = מחר',
      'Excited = נרגש | Polite = מנומס | Dangerous = מסוכן',
      'Decision = החלטה | Environment = סביבה',
    ],
    examples: [
      'I am excited about tomorrow! (אני נרגש לקראת מחר!)',
      'We read books at the library. (אנחנו קוראים ספרים בספרייה)',
    ],
    questions: [
      {
        prompt: 'מה הפירוש של "Library"?',
        options: ['ספרייה', 'מסעדה', 'מגרש', 'חנות'],
        correctIndex: 0,
        hint: 'מקום שקט מלא בספרים שבו לומדים ומשאילים ספרים.',
        explanation: 'Library = ספרייה 📚.',
      },
      {
        prompt: 'מה הפירוש של "Excited"?',
        options: ['עייף', 'נרגש', 'כועס', 'משועמם'],
        correctIndex: 1,
        hint: 'איך מרגישים רגע לפני טיול שנתי או קבלת מתנה שווה?',
        explanation: 'Excited = נרגש / מתלהב.',
      },
      {
        prompt: 'מה הפירוש של "Dangerous"?',
        options: ['בטוח', 'יקר', 'מסוכן', 'מהיר'],
        correctIndex: 2,
        hint: 'מגיע מהמילה Danger (סכנה)!',
        explanation: 'Dangerous = מסוכן ⚠️.',
      },
      {
        prompt: 'מה הפירוש של "Decision"?',
        options: ['שאלה', 'הזמנה', 'החלטה', 'תשובה'],
        correctIndex: 2,
        hint: 'מגיע מהפועל Decide (להחליט).',
        explanation: 'Decision = החלטה.',
      },
      {
        prompt: 'מה הפירוש של "Environment"?',
        options: ['סביבה', 'ממשלה', 'תערוכה', 'הרפתקה'],
        correctIndex: 0,
        hint: 'קשור לשמירה על הטבע, מחזור וכדור הארץ 🌍.',
        explanation: 'Environment = סביבה.',
      },
    ],
  },
  {
    id: 'en_vocab_advanced',
    category: 'english',
    icon: '🌟',
    title: 'אוצר מילים באנגלית — רמת מתקדמים',
    subtitle: 'מילים חזקות שמופיעות בקטעי קריאה ומבחנים',
    summaryBullets: [
      'Achievement = הישג | Responsibility = אחריות | Encourage = לעודד',
      'Essential = חיוני / הכרחי | Consequence = תוצאה / השלכה',
      'Inevitable = בלתי נמנע | Resilient = עמיד ומתאושש מהר',
    ],
    examples: [
      'Winning the prize is a big achievement! (זכייה בפרס היא הישג גדול!)',
      'Water is essential for life. (מים חיוניים לחיים)',
    ],
    questions: [
      {
        prompt: 'מה הפירוש של "Achievement"?',
        options: ['כישלון', 'הישג', 'הסכם', 'הבטחה'],
        correctIndex: 1,
        hint: 'מגיע מהפועל Achieve (להשיג מטרה) 🏆.',
        explanation: 'Achievement = הישג.',
      },
      {
        prompt: 'מה הפירוש של "Responsibility"?',
        options: ['אחריות', 'הזדמנות', 'סקרנות', 'מציאות'],
        correctIndex: 0,
        hint: 'מגיע מהמילה Responsible (אחראי).',
        explanation: 'Responsibility = אחריות.',
      },
      {
        prompt: 'מה הפירוש של "Encourage"?',
        options: ['להתעלם', 'לעודד', 'לאכזב', 'לדחות'],
        correctIndex: 1,
        hint: 'מכיל בתוכו את המילה Courage (אומץ) — לתת למישהו אומץ!',
        explanation: 'Encourage = לעודד ולחזק.',
      },
      {
        prompt: 'מה הפירוש של "Essential"?',
        options: ['מיותר', 'חיוני והכרחי', 'נדיר', 'זמני'],
        correctIndex: 1,
        hint: 'מילה נרדפת ל-Necessary (משהו שאי אפשר בלעדיו).',
        explanation: 'Essential = חיוני / הכרחי.',
      },
      {
        prompt: 'מה הפירוש של "Consequence"?',
        options: ['סיבה', 'יתרון', 'תוצאה והשלכה', 'הנחה'],
        correctIndex: 2,
        hint: 'מה שקורה *בעקבות* מעשה או החלטה שקיבלנו.',
        explanation: 'Consequence = תוצאה / השלכה.',
      },
    ],
  },

  // ── HEBREW GRAMMAR & LANGUAGE ──
  {
    id: 'he_parts',
    category: 'hebrew',
    icon: '📖',
    title: 'שם עצם, פועל ושם תואר',
    subtitle: 'איך מזהים בשנייה כל מילה במשפט בעברית',
    summaryBullets: [
      'שם עצם: שם של אדם, חיה, חפץ, מקום או רעיון (כדור, שולחן, שמחה) — אפשר להוסיף לו ״ה׳ הידיעה״.',
      'פועל: מילה שמתארת פעולה ויש לה זמן (רץ, אכל, יכתוב).',
      'שם תואר: מתאר תכונה של שם עצם (גדול, חכם, כחול, מהיר).',
    ],
    examples: [
      'הילד (שם עצם) החכם (שם תואר) קרא (פועל) ספר (שם עצם).',
    ],
    questions: [
      {
        prompt: 'איזו מילה היא פועל (פעולה)?',
        options: ['מחברת', 'קפץ', 'גבוה', 'שולחן'],
        correctIndex: 1,
        hint: 'חפש את המילה שמתארת משהו שמישהו עשה ויש לה זמן (עבר/הווה/עתיד).',
        explanation: '״קפץ״ היא פעולה בזמן עבר — לכן זה פועל.',
      },
      {
        prompt: 'איזו מילה היא שם תואר במשפט ״הכלב המהיר רץ בגינה״?',
        options: ['הכלב', 'המהיר', 'רץ', 'בגינה'],
        correctIndex: 1,
        hint: 'איזו מילה עונה על השאלה ״איזה כלב?״ (מתארת את התכונה שלו)?',
        explanation: '״המהיר״ מתאר את הכלב — לכן זה שם תואר.',
      },
      {
        prompt: 'איזו מילה היא שם עצם?',
        options: ['שמח', 'ישן', 'מחשב', 'לאט'],
        correctIndex: 2,
        hint: 'נסה להוסיף ״ה׳״ לפני המילה ולבדוק אם זה חפץ או דבר ממשי.',
        explanation: '״מחשב״ הוא חפץ שאפשר להוסיף לו ה׳ (המחשב) — זה שם עצם.',
      },
      {
        prompt: 'איזו מילה היא פועל בזמן עתיד?',
        options: ['כתבתי', 'כותב', 'אכתוב', 'כתיבה'],
        correctIndex: 2,
        hint: 'פועל בעתיד מתחיל באחת מאותיות אית״ן (א, י, ת, נ) ומתאר מה שיקרה בהמשך.',
        explanation: '״אכתוב״ מתאר פעולה שתקרה בעתיד (אות א׳ — אני אכתוב).',
      },
      {
        prompt: 'איזו מילה היא שם תואר?',
        options: ['ילדה', 'מתוק', 'לשחק', 'בית'],
        correctIndex: 1,
        hint: 'חפש מילה שמתארת תכונה של משהו (למשל תפוח ___).',
        explanation: '״מתוק״ מתאר תכונה של שם עצם — לכן זה שם תואר.',
      },
    ],
  },
  {
    id: 'he_inf_action',
    category: 'hebrew',
    icon: '✍️',
    title: 'שם פועל מול שם פעולה',
    subtitle: 'ההבדל הקלאסי שמופיע בכל מבחן בעברית',
    summaryBullets: [
      'שם פועל: תמיד מתחיל באות ל׳ (לכתוב, לרוץ, לשחק) — אין לו זמן ואין לו גוף.',
      'שם פעולה: השם של הפעולה עצמה (כתיבה, ריצה, משחק) — אפשר להוסיף לו ה׳ הידיעה (הכתיבה, הריצה).',
      'טריק מהיר: אם אפשר להגיד ״אני רוצה ___״ → זה שם פועל! אם אפשר להגיד ״ה___ הייתה טובה״ → זה שם פעולה!',
    ],
    examples: [
      'לכתוב (שם פועל) ↔ כתיבה (שם פעולה)',
      'לרוץ (שם פועל) ↔ ריצה (שם פעולה)',
    ],
    questions: [
      {
        prompt: 'איזו מילה היא ״שם פועל״?',
        options: ['ריצה', 'לרוץ', 'רץ', 'ירוץ'],
        correctIndex: 1,
        hint: 'השתמש בטריק: איזו מילה מתחילה ב-ל׳ ומתאימה למשפט ״אני אוהב ___״?',
        explanation: '״לרוץ״ מתחיל ב-ל׳ ומתאר פעולה כללית — זהו שם פועל.',
      },
      {
        prompt: 'איזו מילה היא ״שם פעולה״?',
        options: ['לשחות', 'שחייה', 'שחה', 'ישחה'],
        correctIndex: 1,
        hint: 'נסה לשים ה׳ הידיעה לפני המילה: איזו מילה הופכת ל״ה___ בריאה״?',
        explanation: '״שחייה״ היא השם של הפעולה (השחייה) — זהו שם פעולה.',
      },
      {
        prompt: 'מהו שם הפעולה של הפועל ״לצייר״?',
        options: ['ציירתי', 'ציור', 'מצייר', 'יצייר'],
        correctIndex: 1,
        hint: 'איך קוראים לפעולה עצמה (״ה___ שלי יצא יפה״)?',
        explanation: 'שם הפעולה של לצייר הוא ציור.',
      },
      {
        prompt: 'איזו מילה אינה שם פועל?',
        options: ['לשמור', 'לקרוא', 'קריאה', 'לדבר'],
        correctIndex: 2,
        hint: 'בדוק איזו מילה לא מתחילה ב-ל׳ אלא מתארת את שם הפעולה עצמה.',
        explanation: '״קריאה״ היא שם פעולה; שאר המילים מתחילות ב-ל׳ והן שמות פועל.',
      },
      {
        prompt: 'במשפט ״חשוב להקשיב בשיעור״ — מהי המילה ״להקשיב״?',
        options: ['פועל בעבר', 'שם פועל', 'שם תואר', 'שם עצם'],
        correctIndex: 1,
        hint: 'המילה מתחילה ב-ל׳ ואין לה זמן (עבר/הווה/עתיד).',
        explanation: '״להקשיב״ הוא שם פועל (בניין הפעיל).',
      },
    ],
  },
  {
    id: 'he_binyanim',
    category: 'hebrew',
    icon: '🏛️',
    title: 'עולם 7 הבניינים',
    subtitle: 'זיהוי מהיר של פעל, נפעל, פיעל, הפעיל והתפעל (חטיבה ותיכון)',
    summaryBullets: [
      'כדי לזהות בניין — תמיד מעבירים בראש לעבר, גוף הוא (אתמול הוא ___).',
      'נִ- בהתחלה (נִשְׁבַּר) = נִפְעַל | הִ__ִי_ (הִסְבִּיר) = הִפְעִיל | הִתְ- (הִתְלַבֵּשׁ) = הִתְפַּעֵל.',
      'תבנית קצרה _ָ_ַ_ (כָּתַב) = פָּעַל | תבנית _ִ_ֵּ_ (סִפֵּר, דִּבֵּר) = פִּעֵל.',
    ],
    examples: [
      'הוא הִתְלַבֵּשׁ → התפעל',
      'הוא הִזְמִין → הפעיל',
      'הוא נִכְנַס → נפעל',
    ],
    questions: [
      {
        prompt: 'באיזה בניין הפועל ״הִתְאַמֵּן״?',
        options: ['פעל', 'הפעיל', 'התפעל', 'נפעל'],
        correctIndex: 2,
        hint: 'שים לב לתחילית הִתְ- בתחילת הפועל בעבר!',
        explanation: 'תחילית הִתְ- (התאמן) מציינת את בניין התפעל.',
      },
      {
        prompt: 'באיזה בניין הפועל ״הִכְתִּיב״?',
        options: ['פיעל', 'הפעיל', 'הופעל', 'פעל'],
        correctIndex: 1,
        hint: 'הפועל הוא בתבנית הִ__ִי_ (כמו הזמין, הסביר). איזה בניין זה?',
        explanation: 'הִכְתִּיב הוא בתבנית הִ__ִי_ → בניין הפעיל.',
      },
      {
        prompt: 'באיזה בניין הפועל ״נִפְתַּח״?',
        options: ['נפעל', 'פעל', 'פיעל', 'התפעל'],
        correctIndex: 0,
        hint: 'הפועל בעבר נפתח בתחילית נִ- (פעולה סבילה).',
        explanation: 'נִפְתַּח הוא בבניין נפעל.',
      },
      {
        prompt: 'באיזה בניין הפועל ״דִּבֵּר״?',
        options: ['פעל', 'פיעל', 'הפעיל', 'נפעל'],
        correctIndex: 1,
        hint: 'התבנית היא _ִ_ֵּ_ (כמו סיפר, שיחק, לימד) — איזה בניין זה?',
        explanation: 'דִּבֵּר הוא בבניין פיעל.',
      },
      {
        prompt: 'באיזה בניין הפועל ״מְשַׂחֵק״? (העבר ל״אתמול הוא...״)',
        options: ['פעל', 'פיעל', 'הפעיל', 'התפעל'],
        correctIndex: 1,
        hint: 'העבר לעבר גוף הוא: ״אתמול הוא שִׂיחֵק״ — איזו תבנית קיבלת?',
        explanation: 'אתמול הוא שִׂיחֵק → בניין פיעל!',
      },
    ],
  },

  // ── MATH ──
  {
    id: 'math_mult_order',
    category: 'math',
    icon: '✖️',
    title: 'סדר פעולות חשבון וכפל',
    subtitle: 'למה סוגריים וכפל תמיד קודמים לחיבור וחיסור',
    summaryBullets: [
      'שלב 1: תמיד פותרים קודם את מה שבתוך הסוגריים ( ).',
      'שלב 2: כפל (×) וחילוק (÷) משמאל לימין.',
      'שלב 3: רק בסוף חיבור (+) וחיסור (-).',
    ],
    examples: [
      '2 + 3 × 4 = 2 + 12 = 14 (ולא 20!)',
      '(2 + 3) × 4 = 5 × 4 = 20',
    ],
    questions: [
      {
        prompt: 'חשב:  5 + 3 × 4',
        options: ['32', '17', '23', '12'],
        correctIndex: 1,
        hint: 'אל תיפול במלכודת! איזו פעולה עושים קודם — חיבור או כפל?',
        explanation: 'קודם כפל: 3×4=12, ואז 5+12=17.',
      },
      {
        prompt: 'חשב:  (5 + 3) × 4',
        options: ['17', '32', '20', '24'],
        correctIndex: 1,
        hint: 'כאן יש סוגריים! תמיד מתחילים מהסוגריים לפני הכפל.',
        explanation: 'קודם סוגריים: 5+3=8, ואז 8×4=32.',
      },
      {
        prompt: 'חשב:  20 - 12 ÷ 3',
        options: ['16', '2.6', '8', '14'],
        correctIndex: 0,
        hint: 'חילוק קודם לחיסור! פתור קודם 12 ÷ 3.',
        explanation: 'קודם חילוק: 12÷3=4, ואז 20-4=16.',
      },
      {
        prompt: 'חשב:  6 × 7 + 8',
        options: ['90', '50', '48', '54'],
        correctIndex: 1,
        hint: 'חשב קודם את המכפלה 6 × 7, ורק אחר כך הוסף 8.',
        explanation: '6×7=42, ועוד 8 שווה 50.',
      },
      {
        prompt: 'חשב:  3 × (10 - 4) + 2',
        options: ['20', '28', '24', '18'],
        correctIndex: 0,
        hint: 'סדר השלבים: קודם סוגריים (10-4), אחר כך כפל ב-3, ובסוף +2.',
        explanation: '10-4=6 → 3×6=18 → 18+2=20.',
      },
    ],
  },
  {
    id: 'math_pct_eq',
    category: 'math',
    icon: '📐',
    title: 'אחוזים ומשוואות עם נעלם',
    subtitle: 'טריקים מהירים לחישוב אחוזים ובידוד x במשוואה',
    summaryBullets: [
      '10% ממספר = מחלקים ב-10 (למשל 10% מ-80 זה 8).',
      '25% = רבע (מחלקים ב-4) | 50% = חצי (מחלקים ב-2).',
      'במשוואה עם x: מעבירים מספרים לצד השני בסימן הפוך, ובסוף מחלקים במקדם של x.',
    ],
    examples: [
      '20% מתוך 150 → 10% זה 15, לכן 20% זה 30!',
      '2x + 4 = 14 → 2x = 10 → x = 5',
    ],
    questions: [
      {
        prompt: 'כמה הם 10% מתוך 240?',
        options: ['12', '24', '48', '20'],
        correctIndex: 1,
        hint: 'כדי למצוא 10% מכל מספר עגול, פשוט מחלקים אותו ב-10!',
        explanation: '240 ÷ 10 = 24.',
      },
      {
        prompt: 'כמה הם 25% מתוך 80?',
        options: ['15', '20', '25', '40'],
        correctIndex: 1,
        hint: '25% זה בדיוק רבע — חלק את 80 ב-4!',
        explanation: '80 ÷ 4 = 20.',
      },
      {
        prompt: 'פתור:  2x + 6 = 16',
        options: ['x = 4', 'x = 5', 'x = 6', 'x = 11'],
        correctIndex: 1,
        hint: 'העבר את ה-6 לצד ימין (16 פחות 6), ואז חלק ב-2.',
        explanation: '2x = 10 → x = 5.',
      },
      {
        prompt: 'מוצר עולה 200 ₪ ויש 20% הנחה. כמה ההנחה בשקלים?',
        options: ['20 ₪', '40 ₪', '50 ₪', '160 ₪'],
        correctIndex: 1,
        hint: 'מצא קודם 10% מתוך 200 (מחלקים ב-10), והכפל פי 2!',
        explanation: '10% מ-200 זה 20 ₪, לכן 20% הם 40 ₪.',
      },
      {
        prompt: 'פתור:  3x - 5 = 10',
        options: ['x = 3', 'x = 5', 'x = 6', 'x = 15'],
        correctIndex: 1,
        hint: 'העבר את (-5) לצד השני בסימן הפוך (+5), ואז חלק ב-3.',
        explanation: '3x = 15 → x = 5.',
      },
    ],
  },

  // ── GENERAL KNOWLEDGE (NEW!) ──
  {
    id: 'gen_space_science',
    category: 'general',
    icon: '🚀',
    title: 'חלל, מדע וגוף האדם',
    subtitle: 'עובדות מדהימות על מערכת השמש והמדע סביבנו',
    summaryBullets: [
      'במערכת השמש 8 כוכבי לכת: הגדול ביותר הוא צדק (Jupiter), והאדום הוא מאדים (Mars).',
      'המים רותחים ב-100 מעלות צלזיוס וקופאים ב-0 מעלות.',
      'בגוף האדם הלב שואב דם עם חמצן לכל הגוף, והמוח מנהל את מערכת העצבים.',
    ],
    examples: [
      'כדור הארץ מקיף את השמש פעם ב-365 ימים (שנה).',
    ],
    questions: [
      {
        prompt: 'מהו כוכב הלכת הגדול ביותר במערכת השמש?',
        options: ['מאדים', 'צדק', 'שבתאי', 'נוגה'],
        correctIndex: 1,
        hint: 'שמו באנגלית הוא Jupiter והוא ענק גזים מפורסם.',
        explanation: 'צדק (Jupiter) הוא כוכב הלכת הגדול ביותר במערכת השמש.',
      },
      {
        prompt: 'באיזו טמפרטורה מים רותחים (בגובה פני הים)?',
        options: ['50°C', '80°C', '100°C', '120°C'],
        correctIndex: 2,
        hint: 'חשוב על מספר עגול ומפורסם — קפיאה ב-0°, ורתיחה ב-...?',
        explanation: 'מים רותחים ב-100 מעלות צלזיוס.',
      },
      {
        prompt: 'איזה גז בני האדם חייבים לנשום כדי לחיות?',
        options: ['חמצן', 'הליום', 'פחמן דו-חמצני', 'מימן'],
        correctIndex: 0,
        hint: 'צמחים פולטים את הגז הזה בתהליך הפוטוסינתזה, והריאות שלנו קולטות אותו.',
        explanation: 'בני האדם ובעלי החיים זקוקים לחמצן (O₂) לנשימה.',
      },
      {
        prompt: 'איזה כוכב לכת מכונה ״כוכב הלכת האדום״?',
        options: ['נוגה', 'מאדים', 'חמה', 'נפטון'],
        correctIndex: 1,
        hint: 'האדמה שלו עשירה בתחמוצת ברזל (חלודה) שנותנת לו צבע אדמדם.',
        explanation: 'מאדים (Mars) מכונה כוכב הלכת האדום.',
      },
      {
        prompt: 'כמה ימים לוקח לכדור הארץ להשלים הקפה אחת סביב השמש?',
        options: ['30 ימים', '180 ימים', '365 ימים', '1,000 ימים'],
        correctIndex: 2,
        hint: 'הקפה אחת סביב השמש שווה בדיוק לשנה אחת!',
        explanation: 'כדור הארץ מקיף את השמש תוך כ-365 ימים (שנה אחת).',
      },
    ],
  },
  {
    id: 'gen_israel_world',
    category: 'general',
    icon: '🌍',
    title: 'ישראל, גאוגרפיה והמצאות',
    subtitle: 'ידע כללי שכל אלוף חייב להכיר על ישראל והעולם',
    summaryBullets: [
      'ים המלח הוא המקום הנמוך ביותר על פני כדור הארץ! הכינרת היא אגם המים המתוקים הגדול בישראל.',
      'בעולם 7 יבשות (אסיה הגדולה ביותר) ו-5 אוקיינוסים (האוקיינוס השקט הוא הגדול ביותר).',
      'ישראל מפורסמת כ״אומת הסטארט-אפ״ — כאן פותחו Waze, Disk-on-Key וטפטפות להשקיה!',
    ],
    examples: [
      'ירושלים היא בירת ישראל.',
    ],
    questions: [
      {
        prompt: 'מהו המקום הנמוך ביותר על פני היבשה בכדור הארץ?',
        options: ['ים המלח', 'הכינרת', 'מדבר סהרה', 'הרי האלפים'],
        correctIndex: 0,
        hint: 'הוא נמצא ממש כאן בישראל ומפורסם בכך שצפים בו בלי להתאמץ!',
        explanation: 'ים המלח נמצא כ-430 מטר מתחת לפני הים — הנמוך ביותר בעולם!',
      },
      {
        prompt: 'מהי היבשת הגדולה ביותר בעולם?',
        options: ['אפריקה', 'אירופה', 'אסיה', 'אמריקה'],
        correctIndex: 2,
        hint: 'נמצאות בה סין, הודו, יפן — וגם ישראל!',
        explanation: 'אסיה היא היבשת הגדולה ביותר בשטחה ובאוכלוסייתה.',
      },
      {
        prompt: 'איזו אפליקציית ניווט עולמית פותחה בישראל?',
        options: ['Instagram', 'Waze', 'Spotify', 'Roblox'],
        correctIndex: 1,
        hint: 'משתמשים בה בכל נסיעה ברכב כדי לראות פקקים ומסלול מהיר!',
        explanation: 'אפליקציית Waze פותחה בישראל והפכה להצלחה עולמית.',
      },
      {
        prompt: 'מהו האוקיינוס הגדול ביותר בכדור הארץ?',
        options: ['האוקיינוס האטלנטי', 'האוקיינוס ההודי', 'האוקיינוס השקט', 'הים התיכון'],
        correctIndex: 2,
        hint: 'שמו באנגלית Pacific — שמשמעותו ״שקט / שלו״.',
        explanation: 'האוקיינוס השקט הוא הגדול והעמוק ביותר בעולם.',
      },
      {
        prompt: 'איזה ים גובל בישראל במערב (ליד תל אביב וחיפה)?',
        options: ['ים סוף', 'הים התיכון', 'ים המלח', 'הים השחור'],
        correctIndex: 1,
        hint: 'זהו הים שבו רוחצים בחופי תל אביב, נתניה, חדרה וחיפה.',
        explanation: 'הים התיכון נמצא לאורך כל מישור החוף המערבי של ישראל.',
      },
    ],
  },
  // ── MIDDLE SCHOOL (חטיבה ז׳–ט׳) GEOMETRY & ALGEBRA CURRICULUM UNITS ──
  {
    id: 'math_g79_triangle_congruence',
    category: 'math',
    icon: '📐',
    title: 'חפיפת משולשים וגאומטריה (חטיבה)',
    subtitle: 'משפטי החפיפה צ.ז.צ, ז.צ.ז, צ.צ.צ, סכום זוויות 180° ומשולש שווה־שוקיים',
    summaryBullets: [
      'משפט צ.ז.צ: שתי צלעות והזווית הכלואה ביניהן שוות בהתאמה ← המשולשים חופפים!',
      'משפט ז.צ.ז: שתי זוויות והצלע שביניהן שוות בהתאמה ← המשולשים חופפים!',
      'משפט צ.צ.צ: כל שלוש הצלעות שוות בהתאמה ← המשולשים חופפים!',
      'חשוב מאוד: ז.ז.ז אינו משפט חפיפה (הוא מוכיח דמיון בלבד)!',
      'בכל משולש סכום הזוויות הוא תמיד 180°, ובמשולש שווה־שוקיים זוויות הבסיס שוות.',
    ],
    examples: [
      'אם ΔABC ≅ ΔDEF אז AB = DE, BC = EF ו-∠B = ∠E (לפי סדר האותיות!)',
      'במשולש שווה־שוקיים עם זווית ראש 40°, כל זווית בסיס היא (180°-40°)÷2 = 70°.',
    ],
    questions: [
      {
        prompt: 'בשני משולשים שתי צלעות שוות והזווית הכלואה ביניהן שווה. לפי איזה משפט הם חופפים?',
        options: ['צ.ז.צ (צלע-זווית-צלע)', 'ז.צ.ז (זווית-צלע-זווית)', 'צ.צ.צ (צלע-צלע-צלע)', 'ז.ז.ז'],
        correctIndex: 0,
        hint: 'שים לב לסדר: [[צלע]] → [[זווית שביניהן]] → [[צלע]]!',
        explanation: 'שתי צלעות והזווית הכלואה ביניהן = משפט חפיפה צ.ז.צ.',
      },
      {
        prompt: 'האם 3 זוויות שוות (ז.ז.ז) מספיקות כדי להוכיח ששני משולשים חופפים?',
        options: ['לא — ז.ז.ז מוכיח דמיון בלבד, לא חפיפה', 'כן, תמיד', 'רק במשולש ישר־זווית', 'רק אם הצלעות ארוכות'],
        correctIndex: 0,
        hint: 'משולש קטן ומשולש גדול יכולים להיות עם אותן זוויות — [[ז.ז.ז]] לא קובע גודל!',
        explanation: 'ז.ז.ז מוכיח דמיון ולא חפיפה.',
      },
      {
        prompt: 'נתון ΔABC ≅ ΔDEF. אם AC = 12 ס״מ, מה אורך הצלע DF?',
        options: ['12 ס״מ', '6 ס״מ', '24 ס״מ', 'אי אפשר לדעת'],
        correctIndex: 0,
        hint: 'במשולשים חופפים [[צלעות מתאימות שוות]] (A↔D ו-C↔F)!',
        explanation: 'במשולשים חופפים צלעות מתאימות שוות, לכן DF = AC = 12 ס״מ.',
      },
      {
        prompt: 'במשולש שווה־שוקיים זווית הראש היא 50°. מה גודל כל אחת מזוויות הבסיס?',
        options: ['65°', '50°', '80°', '130°'],
        correctIndex: 0,
        hint: 'חשב ([[180° - 50°]]) וחלק בשתי זוויות הבסיס השוות!',
        explanation: '(180° - 50°) ÷ 2 = 130° ÷ 2 = 65°.',
      },
    ],
  },
  {
    id: 'math_g79_algebra_linear',
    category: 'math',
    icon: '📈',
    title: 'משוואות, פיתגורס ופונקציה קווית (חטיבה)',
    subtitle: 'פתיחת סוגריים, משפט פיתגורס a²+b²=c², שיפוע פונקציה קווית וחוקי חזקות',
    summaryBullets: [
      'משפט פיתגורס במשולש ישר־זווית: a² + b² = c² (שלישיות מפורסמות: 3-4-5, 5-12-13, 6-8-10).',
      'פונקציה קווית y = mx + b: המספר m הוא השיפוע, והמספר b הוא נקודת החיתוך עם ציר y.',
      'בכפל חזקות עם אותו בסיס מחברים מעריכים: a³ × a² = a⁵.',
      'במשוואה עם סוגריים a(x - b) = c פותחים סוגריים בחוק הפילוג ומעבירים אגפים.',
    ],
    examples: [
      'במשולש ישר־זווית עם ניצבים 6 ו-8: c² = 36 + 64 = 100 ← c = 10.',
      'בפונקציה y = 3x - 2, כאשר x = 4 מקבלים y = 3×4 - 2 = 10.',
    ],
    questions: [
      {
        prompt: 'משפט פיתגורס: הניצבים במשולש ישר־זווית הם 6 ס״מ ו-8 ס״מ. מה אורך היתר?',
        options: ['10 ס״מ', '14 ס״מ', '12 ס״מ', '9 ס״מ'],
        correctIndex: 0,
        hint: 'חשב [[6² + 8² = 36 + 64 = 100]] והוצא שורש!',
        explanation: '√(36 + 64) = √100 = 10 ס״מ.',
      },
      {
        prompt: 'פתור:  3(x - 2) = 15',
        options: ['x = 7', 'x = 5', 'x = 3', 'x = 9'],
        correctIndex: 0,
        hint: 'חלק קודם את שני האגפים ב-[[3]]: x - 2 = 5!',
        explanation: 'x - 2 = 5 ← x = 7.',
      },
      {
        prompt: 'בפונקציה הקווית y = 2x + 5, מה ערך ה-y כאשר x = 4?',
        options: ['13', '11', '9', '18'],
        correctIndex: 0,
        hint: 'הצב [[x = 4]]: חשב (2 × 4) + 5!',
        explanation: '2 × 4 + 5 = 8 + 5 = 13.',
      },
      {
        prompt: 'חוקי חזקות:  2⁴ × 2³ = 2^?',
        options: ['7', '12', '1', '8'],
        correctIndex: 0,
        hint: 'בכפל חזקות עם אותו בסיס [[מחברים את המעריכים]] (4 + 3)!',
        explanation: '2⁴ × 2³ = 2^(4+3) = 2⁷.',
      },
    ],
  },
  // ── 12 RICH THEMED ENGLISH VOCABULARY TOPICS (240+ WORDS — PARENT-PINNABLE!) ──
  ...buildThemedEnglishCurriculumUnits(),
];

export interface CustomVocabPair {
  en: string;
  he: string;
  examDate?: string;
  examTitle?: string;
}

/**
 * Dynamically builds a full interactive Curriculum Unit (Complete Mini-Lesson + shuffled multi-question quiz!)
 * from the parent's custom English vocabulary list (e.g. school dictation words!).
 * Shows ALL words without silent truncation and shuffles across the full list!
 */
export function buildCustomVocabUnit(pairs: CustomVocabPair[]): CurriculumUnit | null {
  const clean = (pairs || [])
    .map((p) => ({
      en: String(p.en || '').trim(),
      he: String(p.he || '').trim(),
      examDate: p.examDate,
    }))
    .filter((p) => p.en && p.he);
  if (clean.length < 4) return null;

  // Shuffle ALL words so every single word (including #11-#14+) gets quizzed!
  const shuffledAll = [...clean].sort(() => Math.random() - 0.5);
  const quizItems = shuffledAll.slice(0, Math.min(8, shuffledAll.length));

  const questions: CurriculumQuestion[] = quizItems.map((target) => {
    const distractors = clean
      .filter((p) => p.he !== target.he)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map((p) => p.he);
    const rawOpts = [target.he, ...distractors];
    while (rawOpts.length < 4) rawOpts.push('אחר');
    const shuffled = rawOpts.sort(() => Math.random() - 0.5) as [string, string, string, string];
    const firstHe = target.he.charAt(0);
    return {
      prompt: `מה הפירוש של "${target.en}"?`,
      options: shuffled,
      correctIndex: shuffled.indexOf(target.he),
      hint: `לחץ על 🔊 כדי לשמוע את [[${target.en}]] • הפירוש בעברית מתחיל באות [[${firstHe}]]! נסה לפסול 2 תשובות לא קשורות.`,
      explanation: `${target.en} = ${target.he}.`,
    };
  });

  return {
    id: 'en_custom_parent_vocab',
    category: 'english',
    icon: '✍️',
    title: `אוצר המילים שלי (${clean.length} מילים מההורה)`,
    subtitle: 'כל מילות ההכתבה שהוזנו — ללא חיתוך, עם הגייה ותרגול מלא',
    summaryBullets: clean.map((p) => `${p.en}  =  ${p.he}`),
    examples: ['עבור על כל המילים למעלה, ואז לחץ להתחיל את התרגול או משחק חיבור המילים!'],
    questions,
  };
}
