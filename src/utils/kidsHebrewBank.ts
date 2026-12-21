'use client';

import type { KidsGradeBand, KidsStudyQuestion } from './kidsStudyEngine';

interface PairEntry {
  word: string;
  match: string;
  explanation?: string;
}

interface IdiomEntry {
  idiom: string;
  meaning: string;
  wrong: [string, string, string];
}

interface RootFamily {
  root: string;
  words: string[];
  fakeRoots: [string, string, string];
  intruder: string;
}

const OPPOSITES_BY_GRADE: Record<KidsGradeBand, PairEntry[]> = {
  g1_2: [
    { word: 'גבוה', match: 'נמוך' }, { word: 'גדול', match: 'קטן' }, { word: 'חם', match: 'קר' },
    { word: 'שמח', match: 'עצוב' }, { word: 'מהיר', match: 'איטי' }, { word: 'חזק', match: 'חלש' },
    { word: 'יום', match: 'לילה' }, { word: 'פתוח', match: 'סגור' }, { word: 'נקי', match: 'מלוכלך' },
    { word: 'ארוך', match: 'קצר' }, { word: 'כבד', match: 'קל' }, { word: 'חדש', match: 'ישן' },
  ],
  g3_4: [
    { word: 'אמיץ', match: 'פחדן' }, { word: 'נדיב', match: 'קמצן' }, { word: 'צפוף', match: 'מרווח' },
    { word: 'שקט', match: 'רועש' }, { word: 'גלוי', match: 'נסתר' }, { word: 'יקר', match: 'זול' },
    { word: 'עתיק', match: 'מודרני' }, { word: 'זריז', match: 'עצלן' }, { word: 'מתוק', match: 'מר' },
    { word: 'יבש', match: 'רטוב' }, { word: 'קרוב', match: 'רחוק' }, { word: 'עמוק', match: 'רדוד' },
  ],
  g5_6: [
    { word: 'מנומס', match: 'גס רוח' }, { word: 'חרוץ', match: 'עצלן' }, { word: 'אופטימי', match: 'פסימי' },
    { word: 'ודאי', match: 'מוטל בספק' }, { word: 'הכרחי', match: 'מיותר' }, { word: 'עצמאי', match: 'תלותי' },
    { word: 'זמני', match: 'קבוע' }, { word: 'צנוע', match: 'שחצן' }, { word: 'סבלני', match: 'חסר סבלנות' },
    { word: 'כנה', match: 'מזויף' }, { word: 'חיצוני', match: 'פנימי' }, { word: 'שופע', match: 'דל' },
  ],
  g7_9: [
    { word: 'עקבי', match: 'הפכפך' }, { word: 'ממוקד', match: 'מפוזר' }, { word: 'תכליתי', match: 'סרק' },
    { word: 'סמוי', match: 'גלוי' }, { word: 'נדיר', match: 'שכיח' }, { word: 'מופשט', match: 'מוחשי' },
    { word: 'אובייקטיבי', match: 'סובייקטיבי' }, { word: 'מרוסן', match: 'פרוע' }, { word: 'הגיוני', match: 'מופרך' },
    { word: 'חיוני', match: 'שולי' },
  ],
  g10_12: [
    { word: 'אמביוולנטי', match: 'נחרץ' }, { word: 'ארעי', match: 'תמידי' }, { word: 'לקוני', match: 'ארכני' },
    { word: 'פסיבי', match: 'אקטיבי' }, { word: 'הטרוגני', match: 'הומוגני' }, { word: 'מפורש', match: 'משתמע' },
    { word: 'אימננטי', match: 'חיצוני' }, { word: 'שמרן', match: 'רפורמטור' },
  ],
};

const SYNONYMS_BY_GRADE: Record<KidsGradeBand, PairEntry[]> = {
  g1_2: [
    { word: 'שמח', match: 'עליז' }, { word: 'יפה', match: 'נאה' }, { word: 'גדול', match: 'ענק' },
    { word: 'מהר', match: 'בזריזות' }, { word: 'חבר', match: 'ידיד' }, { word: 'בית', match: 'מעון' },
  ],
  g3_4: [
    { word: 'אמיץ', match: 'נועז' }, { word: 'חכם', match: 'נבון' }, { word: 'שקט', match: 'דממה' },
    { word: 'כעס', match: 'רוגז' }, { word: 'עזר', match: 'סייע' }, { word: 'ביקש', match: 'דרש בנימוס' },
    { word: 'התחיל', match: 'החל' }, { word: 'ראה', match: 'הבחין' },
  ],
  g5_6: [
    { word: 'התמיד', match: 'המשיך בעקביות' }, { word: 'הססן', match: 'מתלבט' }, { word: 'מרהיב', match: 'מפואר' },
    { word: 'נחוש', match: 'החלטי' }, { word: 'חרוץ', match: 'שקדן' }, { word: 'שגיאה', match: 'טעות' },
    { word: 'מסתורי', match: 'עלום' }, { word: 'הציע', match: 'העלה רעיון' },
  ],
  g7_9: [
    { word: 'עקשן', match: 'עיקש' }, { word: 'מובהק', match: 'ברור ובולט' }, { word: 'מהותי', match: 'עקרוני' },
    { word: 'תמציתי', match: 'קצר ולעניין' }, { word: 'חיוני', match: 'הכרחי' }, { word: 'שיטתי', match: 'מסודר ועקבי' },
    { word: 'מפתיע', match: 'בלתי צפוי' }, { word: 'מגמה', match: 'כיוון התפתחות' },
  ],
  g10_12: [
    { word: 'פרדוקס', match: 'סתירה פנימית' }, { word: 'אנלוגיה', match: 'הקבלה / השוואה' },
    { word: 'קונצנזוס', match: 'הסכמה רחבה' }, { word: 'רלוונטי', match: 'נוגע לעניין' },
    { word: 'אלטרנטיבה', match: 'חלופה' }, { word: 'פרופורציה', match: 'יחס מתאים' },
  ],
};

const IDIOMS_BY_GRADE: Record<KidsGradeBand, IdiomEntry[]> = {
  g1_2: [
    { idiom: 'לב זהב', meaning: 'אדם טוב לב ונדיב מאוד', wrong: ['אדם כועס', 'לב ממתכת', 'אדם עצוב'] },
    { idiom: 'ידיים טובות', meaning: 'כישרון לעשות עבודות יצירה ותיקון', wrong: ['ידיים נקיות', 'ידיים גדולות', 'ידיים קרות'] },
    { idiom: 'שמח עד הגג', meaning: 'מאושר ושמח מאוד', wrong: ['עולה על הגג', 'עייף מאוד', 'מפחד מגובה'] },
  ],
  g3_4: [
    { idiom: 'יצא מגדרו', meaning: 'התלהב או התאמץ מעל ומעבר', wrong: ['יצא מהחצר', 'כעס מאוד', 'שכח את הדרך'] },
    { idiom: 'נפל האסימון', meaning: 'הבין פתאום משהו שלא הבין קודם', wrong: ['איבד מטבע', 'שמע רעש חזק', 'הלך לטלפון'] },
    { idiom: 'ראש גדול', meaning: 'לוקח אחריות וחושב קדימה', wrong: ['כובע גדול', 'כאב ראש', 'זיכרון חלש'] },
    { idiom: 'בפה מלא', meaning: 'בביטחון ובגלוי בלי היסוס', wrong: ['תוך כדי אוכל', 'בלחש', 'בפחד'] },
    { idiom: 'עשה חיל', meaning: 'הצליח מאוד במשימתו', wrong: ['התגייס לצבא', 'הפסיד במשחק', 'ויתר מהר'] },
  ],
  g5_6: [
    { idiom: 'טמן ידו בצלחת', meaning: 'התעצל ונמנע מעבודה', wrong: ['אכל מהר', 'בישל ארוחה', 'עזר לחברים'] },
    { idiom: 'על קצה המזלג', meaning: 'בקצרה ובאופן חלקי בלבד', wrong: ['בפירוט רב', 'ברעב גדול', 'בארוחה חגיגית'] },
    { idiom: 'לשבור את הקרח', meaning: 'להפיג מתח וליצור אווירה נעימה', wrong: ['לשחק בשלג', 'להקפיא מים', 'לריב עם מישהו'] },
    { idiom: 'שם מקל בגלגלים', meaning: 'הפריע בכוונה להצלחת מישהו', wrong: ['תיקן אופניים', 'עזר לדחוף', 'בנה עגלה'] },
    { idiom: 'הפך עולמות', meaning: 'עשה מאמץ אדיר להשיג מטרה', wrong: ['טייל בחו״ל', 'בלגן את החדר', 'ויתר מיד'] },
    { idiom: 'טוב שם משמן טוב', meaning: 'מוניטין טוב חשוב יותר מעושר', wrong: ['שמן זית יקר', 'שם ארוך עדיף', 'בישול טעים'] },
    { idiom: 'אין חכם כבעל ניסיון', meaning: 'הניסיון המעשי מלמד הכי טוב', wrong: ['רק ספרים מלמדים', 'אסור לטעות', 'הגיל לא משנה'] },
    { idiom: 'שבע פעמים ייפול צדיק וקם', meaning: 'לא מוותרים גם אחרי כישלונות', wrong: ['צריך להיזהר ממדרגות', 'אסור לנסות שוב', 'מספר המזל הוא 7'] },
  ],
  g7_9: [
    { idiom: 'קפא על שמריו', meaning: 'לא התקדם ולא התחדש', wrong: ['התרגש מאוד', 'עבד בקור', 'הצליח בגדול'] },
    { idiom: 'יצא שכרו בהפסדו', meaning: 'הנזק היה גדול מהתועלת', wrong: ['הרוויח משכורת כפולה', 'הצליח במפתיע', 'קיבל פרס'] },
    { idiom: 'השליך יהבו על', meaning: 'סמך ובטח במישהו לחלוטין', wrong: ['כעס עליו', 'זרק חפץ', 'התעלם ממנו'] },
    { idiom: 'עלה על שרטון', meaning: 'נתקל בקושי ונעצר', wrong: ['הפליג במהירות', 'הגיע לפסגה', 'מצא אוצר'] },
    { idiom: 'אבן נגף', meaning: 'מכשול שמפריע להתקדמות', wrong: ['אבן יקרה', 'בניין חזק', 'מתנה גדולה'] },
    { idiom: 'כחומר ביד היוצר', meaning: 'קל לעיצוב ולהשפעה', wrong: ['קשה מאוד לשינוי', 'פסל מאבן', 'אומנות עתיקה'] },
  ],
  g10_12: [
    { idiom: 'לא דובים ולא יער', meaning: 'הדבר לא היה ולא נברא', wrong: ['טיול בטבע', 'סכנה גדולה', 'סוד כמוס'] },
    { idiom: 'אות מתה', meaning: 'חוק או כלל שאינו מיושם בפועל', wrong: ['אות חסרה במילה', 'ספר ישן', 'חתימה רשמית'] },
    { idiom: 'מס שפתיים', meaning: 'הסכמה במילים בלבד ללא כוונה אמיתית', wrong: ['תשלום למדינה', 'נאום מרגש', 'שתיקה מוחלטת'] },
    { idiom: 'עקב אכילס', meaning: 'נקודת התורפה המרכזית', wrong: ['יתרון אדיר', 'ריצה מהירה', 'שריון חזק'] },
    { idiom: 'חציית הרוביקון', meaning: 'צעד גורלי שאין ממנו דרך חזרה', wrong: ['טיול בנהר', 'החלטה זמנית', 'ויתור קל'] },
  ],
};

const ROOT_FAMILIES: RootFamily[] = [
  { root: 'כ-ת-ב', words: ['מַכְתֵּבָה', 'מִכְתָּב', 'כּוֹתֵב', 'הַכְתָּבָה'], fakeRoots: ['מ-כ-ת', 'ת-ב-ה', 'כ-ב-ת'], intruder: 'כּוֹכָב' },
  { root: 'ש-מ-ר', words: ['מִשְׁמֶרֶת', 'שׁוֹמֵר', 'לִשְׁמֹר', 'שְׁמִירָה'], fakeRoots: ['מ-ש-ר', 'ש-ר-מ', 'מ-ר-ת'], intruder: 'שֶׁמֶשׁ' },
  { root: 'ל-מ-ד', words: ['תַּלְמִיד', 'מְלַמֵּד', 'לְמִידָה', 'לִמּוּדִים'], fakeRoots: ['ת-ל-מ', 'מ-ד-ד', 'ל-ד-ה'], intruder: 'מְדִינָה' },
  { root: 'ס-פ-ר', words: ['סִפְרִיָּה', 'סִפּוּר', 'מִסְפָּר', 'סוֹפֵר'], fakeRoots: ['מ-ס-פ', 'ס-ר-פ', 'פ-ר-ה'], intruder: 'סֵפֶל' },
  { root: 'ש-מ-ע', words: ['מַשְׁמָעוּת', 'שְׁמוּעָה', 'מִשְׁמַעַת', 'לִשְׁמֹעַ'], fakeRoots: ['מ-ש-ע', 'ש-ע-ה', 'מ-ע-ת'], intruder: 'שֶׁמֶשׁ' },
  { root: 'ב-נ-ה', words: ['בִּנְיָן', 'מִבְנֶה', 'בּוֹנֶה', 'בְּנִיָּה'], fakeRoots: ['מ-ב-נ', 'ב-י-ן', 'נ-י-ה'], intruder: 'בַּנָּנָה' },
  { root: 'ח-ש-ב', words: ['מַחְשֵׁב', 'מַחֲשָׁבָה', 'חֶשְׁבּוֹן', 'חוֹשֵׁב'], fakeRoots: ['מ-ח-ש', 'ש-ב-ת', 'ח-ב-ב'], intruder: 'חֹשֶׁךְ' },
  { root: 'ע-ב-ד', words: ['עֲבוֹדָה', 'מַעְבָּדָה', 'עוֹבֵד', 'עִבּוּד'], fakeRoots: ['מ-ע-ב', 'ב-ד-ד', 'ע-ד-ד'], intruder: 'עֶרֶב' },
  { root: 'צ-ל-ח', words: ['הַצְלָחָה', 'מַצְלִיחַ', 'מוּצְלָח', 'לְהַצְלִיחַ'], fakeRoots: ['ה-צ-ל', 'מ-צ-ל', 'ל-ח-ץ'], intruder: 'צַלַּחַת' },
  { root: 'ד-ב-ר', words: ['דִּבּוּר', 'מְדַבֵּר', 'מִדְבָּר', 'דָּבָר'], fakeRoots: ['מ-ד-ב', 'ב-ר-ר', 'ד-ר-ך'], intruder: 'דְּבַשׁ' },
  { root: 'ר-ק-ד', words: ['רִקּוּד', 'רַקְדָן', 'לִרְקֹד', 'מַרְקִיד'], fakeRoots: ['ר-ק-ק', 'ק-ד-ם', 'ר-ד-ף'], intruder: 'קַדְמוֹן' },
  { root: 'ז-כ-ר', words: ['זִכָּרוֹן', 'תִּזְכֹּרֶת', 'מַזְכִּיר', 'לִזְכֹּר'], fakeRoots: ['ת-ז-כ', 'מ-ז-כ', 'כ-ר-ם'], intruder: 'זְכוּכִית' },
];

const NUMBER_AGREEMENT: Array<{ prompt: string; answer: string; wrong: [string, string, string]; explanation: string }> = [
  { prompt: 'איך אומרים נכון? ״יש לי ___ ספרים״', answer: 'שלושה', wrong: ['שלוש', 'שלושת', 'שליש'], explanation: 'ספר אחד (זכר) → שלושה ספרים.' },
  { prompt: 'איך אומרים נכון? ״קניתי ___ מחברות״', answer: 'חמש', wrong: ['חמישה', 'חמשת', 'חמישי'], explanation: 'מחברת אחת (נקבה) → חמש מחברות.' },
  { prompt: 'איך אומרים נכון בעברית תקנית?', answer: 'שני שקלים', wrong: ['שתי שקל', 'שתיים שקלים', 'שני שקל'], explanation: 'שקל אחד (זכר) → שני שקלים.' },
  { prompt: 'איך אומרים נכון? ״עברו ___ דקות״', answer: 'שבע', wrong: ['שבעה', 'שבעת', 'שביעית'], explanation: 'דקה אחת (נקבה) → שבע דקות.' },
  { prompt: 'איך אומרים נכון? ״בכיתה יש ___ שולחנות״', answer: 'תשעה', wrong: ['תשע', 'תשעת', 'תשיעי'], explanation: 'שולחן אחד (זכר) → תשעה שולחנות.' },
  { prompt: 'איך אומרים נכון? ״___ ילדות שיחקו בחצר״', answer: 'ארבע', wrong: ['ארבעה', 'ארבעת', 'רביעית'], explanation: 'ילדה אחת (נקבה) → ארבע ילדות.' },
  { prompt: 'איך אומרים נכון? ״הסרט נמשך ___ שעות״', answer: 'שלוש', wrong: ['שלושה', 'שלושת', 'שלישי'], explanation: 'שעה אחת (נקבה) → שלוש שעות.' },
  { prompt: 'איך אומרים נכון? ״זכיתי ב-___ פרסים״', answer: 'שישה', wrong: ['שש', 'ששת', 'שישי'], explanation: 'פרס אחד (זכר) → שישה פרסים.' },
  { prompt: 'איך אומרים נכון? ״___ ימים עד החופש״', answer: 'שמונה (שְׁמוֹנָה)', wrong: ['שמונה (בנקבה)', 'שמונת', 'שמיני'], explanation: 'יום אחד (זכר) → שמונה ימים (שְׁמוֹנָה).' },
  { prompt: 'איך אומרים נכון? ״___ תלמידים השתתפו״ (11)', answer: 'אחד עשר', wrong: ['אחת עשרה', 'אחד עשרה', 'אחת עשר'], explanation: 'תלמיד אחד (זכר) → אחד עשר תלמידים.' },
];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Generates rich, non-repeating Hebrew Language questions (Opposites, Synonyms, Idioms,
 * Root Families, Odd-One-Out Root, and Gender-Number Agreement) across Grades 1–12.
 */
export function generateDynamicHebrewQuestion(
  grade: KidsGradeBand,
  skillLevel: number,
  avoidPrompts: Set<string>
): KidsStudyQuestion {
  const lvl = Math.max(1, Math.min(5, Math.round(skillLevel)));
  const roll = Math.random();

  // 1. Opposites (~25%)
  if (roll < 0.25) {
    const list = OPPOSITES_BY_GRADE[grade] || OPPOSITES_BY_GRADE.g5_6;
    for (const pair of shuffle(list)) {
      const prompt = `מהי המילה ההפוכה ל״${pair.word}״?`;
      if (avoidPrompts.has(prompt)) continue;
      const distractors = shuffle(list.filter((p) => p.word !== pair.word && p.match !== pair.match))
        .slice(0, 3)
        .map((p) => p.match);
      const mixed = shuffle([pair.match, ...distractors]);
      return {
        id: `heb_opp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: 'hebrew',
        prompt,
        options: mixed,
        correctIndex: mixed.indexOf(pair.match),
        explanation: `ההפך מ״${pair.word}״ הוא ״${pair.match}״.`,
        difficulty: lvl,
      };
    }
  }

  // 2. Synonyms (~20%)
  if (roll < 0.45) {
    const list = SYNONYMS_BY_GRADE[grade] || SYNONYMS_BY_GRADE.g5_6;
    for (const pair of shuffle(list)) {
      const prompt = `מהי המילה הנרדפת (הדומה במשמעות) ל״${pair.word}״?`;
      if (avoidPrompts.has(prompt)) continue;
      const distractors = shuffle(list.filter((p) => p.word !== pair.word && p.match !== pair.match))
        .slice(0, 3)
        .map((p) => p.match);
      const mixed = shuffle([pair.match, ...distractors]);
      return {
        id: `heb_syn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: 'hebrew',
        prompt,
        options: mixed,
        correctIndex: mixed.indexOf(pair.match),
        explanation: `״${pair.match}״ היא מילה נרדפת ל״${pair.word}״.`,
        difficulty: lvl,
      };
    }
  }

  // 3. Idioms & Expressions (~25%)
  if (roll < 0.7) {
    const list = IDIOMS_BY_GRADE[grade] || IDIOMS_BY_GRADE.g5_6;
    for (const item of shuffle(list)) {
      const prompt = `מה פירוש הביטוי ״${item.idiom}״?`;
      if (avoidPrompts.has(prompt)) continue;
      const mixed = shuffle([item.meaning, ...item.wrong]);
      return {
        id: `heb_id_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: 'hebrew',
        prompt,
        options: mixed,
        correctIndex: mixed.indexOf(item.meaning),
        explanation: `״${item.idiom}״ פירושו: ${item.meaning}.`,
        difficulty: lvl,
      };
    }
  }

  // 4. Root Families & Odd-One-Out (~18%, grades 3+)
  if (roll < 0.88 && grade !== 'g1_2') {
    for (const fam of shuffle(ROOT_FAMILIES)) {
      const askOdd = Math.random() < 0.45;
      if (askOdd) {
        const trio = shuffle(fam.words).slice(0, 3);
        const prompt = `איזו מילה אינה מאותו שורש (${fam.root})?`;
        if (avoidPrompts.has(prompt)) continue;
        const mixed = shuffle([fam.intruder, ...trio]);
        return {
          id: `heb_ro_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          subject: 'hebrew',
          prompt,
          options: mixed,
          correctIndex: mixed.indexOf(fam.intruder),
          explanation: `המילה ״${fam.intruder}״ יוצאת דופן — שאר המילים הן משורש ${fam.root}.`,
          difficulty: lvl,
        };
      } else {
        const w = pickRandom(fam.words);
        const prompt = `מהו השורש של המילה ״${w}״?`;
        if (avoidPrompts.has(prompt)) continue;
        const mixed = shuffle([fam.root, ...fam.fakeRoots]);
        return {
          id: `heb_rt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          subject: 'hebrew',
          prompt,
          options: mixed,
          correctIndex: mixed.indexOf(fam.root),
          explanation: `השורש של ״${w}״ הוא ${fam.root} (כמו ${fam.words.filter((x) => x !== w).slice(0, 2).join(', ')}).`,
          difficulty: lvl,
        };
      }
    }
  }

  // 5. Number Agreement (~12%)
  for (const numQ of shuffle(NUMBER_AGREEMENT)) {
    if (avoidPrompts.has(numQ.prompt)) continue;
    const mixed = shuffle([numQ.answer, ...numQ.wrong]);
    return {
      id: `heb_num_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      subject: 'hebrew',
      prompt: numQ.prompt,
      options: mixed,
      correctIndex: mixed.indexOf(numQ.answer),
      explanation: numQ.explanation,
      difficulty: lvl,
    };
  }

  // Fallback
  const fb = pickRandom(OPPOSITES_BY_GRADE[grade] || OPPOSITES_BY_GRADE.g5_6);
  const distractors = shuffle((OPPOSITES_BY_GRADE[grade] || OPPOSITES_BY_GRADE.g5_6).filter((p) => p.word !== fb.word))
    .slice(0, 3)
    .map((p) => p.match);
  const mixed = shuffle([fb.match, ...distractors]);
  return {
    id: `heb_fb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    subject: 'hebrew',
    prompt: `מהי המילה ההפוכה ל״${fb.word}״?`,
    options: mixed,
    correctIndex: mixed.indexOf(fb.match),
    explanation: `ההפך מ״${fb.word}״ הוא ״${fb.match}״.`,
    difficulty: lvl,
  };
}
