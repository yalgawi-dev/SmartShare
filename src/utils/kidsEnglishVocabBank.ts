'use client';

import type { KidsGradeBand, KidsStudyQuestion } from './kidsStudyEngine';
import { EXTENDED_CORE_VOCAB } from './kidsEnglishExtendedVocab';

interface VocabEntry {
  en: string;
  he: string;
  hint?: string;
}

interface VerbEntry {
  v1: string;
  v1Third: string; // plays / goes / watches
  vIng: string;    // playing / going
  v2: string;      // went / ate
  he: string;      // ללכת / לאכול
  obj: string;     // to the park / pizza
}

const VOCAB_BY_GRADE: Record<KidsGradeBand, VocabEntry[]> = {
  g1_2: [
    { en: 'Apple', he: 'תפוח' }, { en: 'Banana', he: 'בננה' }, { en: 'Dog', he: 'כלב' },
    { en: 'Cat', he: 'חתול' }, { en: 'Bird', he: 'ציפור' }, { en: 'Fish', he: 'דג' },
    { en: 'Sun', he: 'שמש' }, { en: 'Moon', he: 'ירח' }, { en: 'Star', he: 'כוכב' },
    { en: 'Water', he: 'מים' }, { en: 'Milk', he: 'חלב' }, { en: 'Bread', he: 'לחם' },
    { en: 'Book', he: 'ספר' }, { en: 'Pen', he: 'עט' }, { en: 'Bag', he: 'תיק' },
    { en: 'House', he: 'בית' }, { en: 'Tree', he: 'עץ' }, { en: 'Flower', he: 'פרח' },
    { en: 'Red', he: 'אדום' }, { en: 'Blue', he: 'כחול' }, { en: 'Green', he: 'ירוק' },
    { en: 'Yellow', he: 'צהוב' }, { en: 'Happy', he: 'שמח' }, { en: 'Sad', he: 'עצוב' },
    { en: 'Big', he: 'גדול' }, { en: 'Small', he: 'קטן' }, { en: 'Hot', he: 'חם' },
    { en: 'Cold', he: 'קר' }, { en: 'Ball', he: 'כדור' }, { en: 'Car', he: 'מכונית' },
    { en: 'School', he: 'בית ספר' }, { en: 'Friend', he: 'חבר' }, { en: 'Mom', he: 'אמא' },
    { en: 'Dad', he: 'אבא' }, { en: 'Rain', he: 'גשם' }, { en: 'Cake', he: 'עוגה' },
  ],
  g3_4: [
    { en: 'Library', he: 'ספרייה' }, { en: 'Tomorrow', he: 'מחר' }, { en: 'Yesterday', he: 'אתמול' },
    { en: 'Breakfast', he: 'ארוחת בוקר' }, { en: 'Dinner', he: 'ארוחת ערב' }, { en: 'Kitchen', he: 'מטבח' },
    { en: 'Window', he: 'חלון' }, { en: 'Mountain', he: 'הר' }, { en: 'Beach', he: 'חוף ים' },
    { en: 'Forest', he: 'יער' }, { en: 'River', he: 'נהר' }, { en: 'Bridge', he: 'גשר' },
    { en: 'Weather', he: 'מזג אוויר' }, { en: 'Winter', he: 'חורף' }, { en: 'Summer', he: 'קיץ' },
    { en: 'Spring', he: 'אביב' }, { en: 'Autumn', he: 'סתיו' }, { en: 'Holiday', he: 'חג / חופשה' },
    { en: 'Neighbor', he: 'שכן' }, { en: 'Teacher', he: 'מורה' }, { en: 'Doctor', he: 'רופא' },
    { en: 'Strong', he: 'חזק' }, { en: 'Weak', he: 'חלש' }, { en: 'Fast', he: 'מהיר' },
    { en: 'Slow', he: 'איטי' }, { en: 'Quiet', he: 'שקט' }, { en: 'Loud', he: 'רועש' },
    { en: 'Clean', he: 'נקי' }, { en: 'Dirty', he: 'מלוכלך' }, { en: 'Hungry', he: 'רעב' },
    { en: 'Thirsty', he: 'צמא' }, { en: 'Tired', he: 'עייף' }, { en: 'Answer', he: 'תשובה' },
    { en: 'Question', he: 'שאלה' }, { en: 'Picture', he: 'תמונה' }, { en: 'Journey', he: 'מסע' },
  ],
  g5_6: [
    { en: 'Environment', he: 'סביבה' }, { en: 'Decision', he: 'החלטה' }, { en: 'Dangerous', he: 'מסוכן' },
    { en: 'Excited', he: 'נרגש' }, { en: 'Polite', he: 'מנומס' }, { en: 'Rude', he: 'גס רוח' },
    { en: 'Adventure', he: 'הרפתקה' }, { en: 'Celebrate', he: 'לחגוג' }, { en: 'Discover', he: 'לגלות' },
    { en: 'Protect', he: 'להגן' }, { en: 'Improve', he: 'לשפר' }, { en: 'Explain', he: 'להסביר' },
    { en: 'Promise', he: 'להבטיח' }, { en: 'Remember', he: 'לזכור' }, { en: 'Forget', he: 'לשכוח' },
    { en: 'Careful', he: 'זהיר' }, { en: 'Brave', he: 'אמיץ' }, { en: 'Honest', he: 'כן / ישר' },
    { en: 'Famous', he: 'מפורסם' }, { en: 'Crowded', he: 'צפוף' }, { en: 'Delicious', he: 'טעים מאוד' },
    { en: 'Expensive', he: 'יקר' }, { en: 'Cheap', he: 'זול' }, { en: 'Ancient', he: 'עתיק' },
    { en: 'Modern', he: 'מודרני' }, { en: 'Healthy', he: 'בריא' }, { en: 'Success', he: 'הצלחה' },
    { en: 'Mistake', he: 'טעות' }, { en: 'Message', he: 'הודעה' }, { en: 'Invite', he: 'להזמין' },
    { en: 'Prepare', he: 'להתכונן' }, { en: 'Compare', he: 'להשוות' }, { en: 'Practice', he: 'לתרגל' },
    { en: 'Schedule', he: 'לוח זמנים' }, { en: 'Treasure', he: 'אוצר' }, { en: 'Champion', he: 'אלוף' },
    { en: 'Challenge', he: 'אתגר' }, { en: 'Victory', he: 'ניצחון' }, { en: 'Energy', he: 'אנרגיה' },
    { en: 'Science', he: 'מדע' },
  ],
  g7_9: [
    { en: 'Achievement', he: 'הישג' }, { en: 'Responsibility', he: 'אחריות' }, { en: 'Encourage', he: 'לעודד' },
    { en: 'Essential', he: 'חיוני / הכרחי' }, { en: 'Opportunity', he: 'הזדמנות' }, { en: 'Curiosity', he: 'סקרנות' },
    { en: 'Confidence', he: 'ביטחון עצמי' }, { en: 'Influence', he: 'השפעה' }, { en: 'Solution', he: 'פתרון' },
    { en: 'Evidence', he: 'ראיה / הוכחה' }, { en: 'Persuade', he: 'לשכנע' }, { en: 'Overcome', he: 'להתגבר על' },
    { en: 'Contribute', he: 'לתרום' }, { en: 'Participate', he: 'להשתתף' }, { en: 'Recognize', he: 'לזהות / להכיר ב' },
    { en: 'Appreciate', he: 'להעריך' }, { en: 'Independent', he: 'עצמאי' }, { en: 'Reliable', he: 'אמין' },
    { en: 'Temporary', he: 'זמני' }, { en: 'Permanent', he: 'קבוע' }, { en: 'Significant', he: 'משמעותי' },
    { en: 'Accurate', he: 'מדויק' }, { en: 'Efficient', he: 'יעיל' }, { en: 'Generous', he: 'נדיב' },
    { en: 'Anxious', he: 'מודאג / חרד' }, { en: 'Determined', he: 'נחוש' }, { en: 'Flexible', he: 'גמיש' },
    { en: 'Habit', he: 'הרגל' }, { en: 'Strategy', he: 'אסטרטגיה' }, { en: 'Tradition', he: 'מסורת' },
    { en: 'Atmosphere', he: 'אווירה' }, { en: 'Technology', he: 'טכנולוגיה' }, { en: 'Community', he: 'קהילה' },
    { en: 'Volunteer', he: 'להתנדב' }, { en: 'Negotiate', he: 'לנהל משא ומתן' }, { en: 'Prevent', he: 'למנוע' },
  ],
  g10_12: [
    { en: 'Inevitable', he: 'בלתי נמנע' }, { en: 'Ambiguous', he: 'דו-משמעי / לא ברור' },
    { en: 'Resilient', he: 'עמיד / בעל חוסן' }, { en: 'Substantial', he: 'משמעותי / ניכר' },
    { en: 'Consequence', he: 'תוצאה / השלכה' }, { en: 'Controversial', he: 'שנוי במחלוקת' },
    { en: 'Phenomenon', he: 'תופעה' }, { en: 'Hypothesis', he: 'השערה' },
    { en: 'Perspective', he: 'נקודת מבט' }, { en: 'Integrity', he: 'יושרה' },
    { en: 'Dilemma', he: 'דילמה / התלבטות' }, { en: 'Incentive', he: 'תמריץ' },
    { en: 'Innovative', he: 'חדשני' }, { en: 'Sustainable', he: 'בר-קיימא' },
    { en: 'Comprehensive', he: 'מקיף' }, { en: 'Vulnerable', he: 'פגיע' },
    { en: 'Profound', he: 'עמוק / מהותי' }, { en: 'Pragmatic', he: 'מעשי / פרגמטי' },
    { en: 'Skeptical', he: 'ספקן' }, { en: 'Obsolete', he: 'מיושן / שיצא משימוש' },
    { en: 'Accelerate', he: 'להאיץ' }, { en: 'Implement', he: 'ליישם' },
    { en: 'Alleviate', he: 'להקל על' }, { en: 'Undermine', he: 'לערער / לחתור תחת' },
    { en: 'Elaborate', he: 'לפרט / להרחיב' }, { en: 'Distinguish', he: 'להבחין בין' },
    { en: 'Fluctuate', he: 'להשתנות בתנודות' }, { en: 'Simultaneous', he: 'בו-זמני' },
    { en: 'Coherent', he: 'עקבי וברור' }, { en: 'Criteria', he: 'קריטריונים' },
    { en: 'Prejudice', he: 'דעה קדומה' }, { en: 'Consensus', he: 'הסכמה רחבה' },
  ],
};

const IRREGULAR_VERBS: VerbEntry[] = [
  { v1: 'go', v1Third: 'goes', vIng: 'going', v2: 'went', he: 'ללכת', obj: 'to the park' },
  { v1: 'eat', v1Third: 'eats', vIng: 'eating', v2: 'ate', he: 'לאכול', obj: 'pizza' },
  { v1: 'write', v1Third: 'writes', vIng: 'writing', v2: 'wrote', he: 'לכתוב', obj: 'a story' },
  { v1: 'buy', v1Third: 'buys', vIng: 'buying', v2: 'bought', he: 'לקנות', obj: 'new shoes' },
  { v1: 'see', v1Third: 'sees', vIng: 'seeing', v2: 'saw', he: 'לראות', obj: 'a great movie' },
  { v1: 'take', v1Third: 'takes', vIng: 'taking', v2: 'took', he: 'לקחת', obj: 'the bus' },
  { v1: 'give', v1Third: 'gives', vIng: 'giving', v2: 'gave', he: 'לתת', obj: 'a nice gift' },
  { v1: 'make', v1Third: 'makes', vIng: 'making', v2: 'made', he: 'להכין', obj: 'a cake' },
  { v1: 'swim', v1Third: 'swims', vIng: 'swimming', v2: 'swam', he: 'לשחות', obj: 'in the pool' },
  { v1: 'drink', v1Third: 'drinks', vIng: 'drinking', v2: 'drank', he: 'לשתות', obj: 'cold water' },
  { v1: 'win', v1Third: 'wins', vIng: 'winning', v2: 'won', he: 'לנצח', obj: 'the match' },
  { v1: 'lose', v1Third: 'loses', vIng: 'losing', v2: 'lost', he: 'לאבד', obj: 'the keys' },
  { v1: 'build', v1Third: 'builds', vIng: 'building', v2: 'built', he: 'לבנות', obj: 'a cool tower' },
  { v1: 'bring', v1Third: 'brings', vIng: 'bringing', v2: 'brought', he: 'להביא', obj: 'the snacks' },
  { v1: 'think', v1Third: 'thinks', vIng: 'thinking', v2: 'thought', he: 'לחשוב', obj: 'about the puzzle' },
  { v1: 'catch', v1Third: 'catches', vIng: 'catching', v2: 'caught', he: 'לתפוס', obj: 'the ball' },
  { v1: 'speak', v1Third: 'speaks', vIng: 'speaking', v2: 'spoke', he: 'לדבר', obj: 'English well' },
  { v1: 'break', v1Third: 'breaks', vIng: 'breaking', v2: 'broke', he: 'לשבור', obj: 'the record' },
  { v1: 'choose', v1Third: 'chooses', vIng: 'choosing', v2: 'chose', he: 'לבחור', obj: 'the blue team' },
  { v1: 'send', v1Third: 'sends', vIng: 'sending', v2: 'sent', he: 'לשלוח', obj: 'a message' },
  { v1: 'sleep', v1Third: 'sleeps', vIng: 'sleeping', v2: 'slept', he: 'לישון', obj: 'early' },
  { v1: 'fly', v1Third: 'flies', vIng: 'flying', v2: 'flew', he: 'לטוס', obj: 'to London' },
  { v1: 'draw', v1Third: 'draws', vIng: 'drawing', v2: 'drew', he: 'לצייר', obj: 'a dragon' },
  { v1: 'run', v1Third: 'runs', vIng: 'running', v2: 'ran', he: 'לרוץ', obj: 'very fast' },
  { v1: 'sing', v1Third: 'sings', vIng: 'singing', v2: 'sang', he: 'לשיר', obj: 'a song' },
  { v1: 'teach', v1Third: 'teaches', vIng: 'teaching', v2: 'taught', he: 'ללמד', obj: 'math' },
];

const SUBJECTS_3RD = ['Dan', 'Noa', 'Tom', 'Maya', 'He', 'She', 'My friend', 'My sister', 'My brother'];
const SUBJECTS_PLURAL = ['We', 'They', 'The kids', 'My friends', 'You'];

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

export function getMergedVocabForGrade(grade: KidsGradeBand): VocabEntry[] {
  const base = VOCAB_BY_GRADE[grade] || VOCAB_BY_GRADE.g5_6;
  const extra = EXTENDED_CORE_VOCAB[grade] || [];
  if (extra.length === 0) return base;
  const seen = new Set<string>(base.map((w) => w.en.toLowerCase()));
  const merged = [...base];
  for (const item of extra) {
    const key = item.en.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Generates a fresh, non-repeating English Vocabulary OR Procedural Grammar question
 * (1,400+ unique combinations across Grades 1–12, zero AI tokens!).
 */
export function generateDynamicEnglishQuestion(
  grade: KidsGradeBand,
  skillLevel: number,
  avoidPrompts: Set<string>
): KidsStudyQuestion {
  const lvl = Math.max(1, Math.min(5, Math.round(skillLevel)));
  const vocabList = getMergedVocabForGrade(grade);

  // 55% Vocabulary (both EN->HE & HE->EN), 45% Procedural Grammar Sentences!
  const tryVocab = Math.random() < 0.55;

  if (tryVocab) {
    const candidates = shuffle(vocabList);
    for (const entry of candidates) {
      const enToHe = Math.random() < 0.55;
      const prompt = enToHe
        ? `מה הפירוש של המילה "${entry.en}"?`
        : `איך אומרים "${entry.he}" באנגלית?`;
      if (avoidPrompts.has(prompt)) continue;

      const distractors = shuffle(vocabList.filter((w) => w.en !== entry.en && w.he !== entry.he))
        .slice(0, 3)
        .map((w) => (enToHe ? w.he : w.en));
      const answer = enToHe ? entry.he : entry.en;
      const mixed = shuffle([answer, ...distractors]);

      return {
        id: `eng_v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: 'english',
        prompt,
        options: mixed,
        correctIndex: mixed.indexOf(answer),
        explanation: `${entry.en} = ${entry.he}.`,
        difficulty: lvl,
      };
    }
  }

  // Procedural Grammar Generator (100+ fresh sentences!)
  for (let attempt = 0; attempt < 12; attempt++) {
    const verb = pickRandom(IRREGULAR_VERBS);
    const subj3 = pickRandom(SUBJECTS_3RD);
    const subjP = pickRandom(SUBJECTS_PLURAL);

    const mode = grade === 'g1_2' ? 0 : grade === 'g3_4' ? Math.floor(Math.random() * 3) : Math.floor(Math.random() * 5);
    let prompt = '';
    let answer = '';
    let wrong: string[] = [];
    let explanation = '';

    if (mode === 0) {
      // Present Progressive (right now)
      const usePlural = Math.random() < 0.45;
      const subj = usePlural ? subjP : subj3;
      const aux = usePlural ? 'are' : 'is';
      prompt = `השלם (עכשיו): "Look! ${subj} ___ ${verb.obj} right now."`;
      answer = `${aux} ${verb.vIng}`;
      wrong = [verb.v1, verb.v1Third, `${usePlural ? 'is' : 'are'} ${verb.vIng}`];
      explanation = `מילת הרמז right now מציינת הווה ממושך (Present Progressive): עם ${subj} משתמשים ב-${aux} ${verb.vIng}.`;
    } else if (mode === 1) {
      // Present Simple (every day / usually)
      const freq = pickRandom(['every day', 'every week', 'usually', 'every Friday']);
      prompt = `השלם (הרגל קבוע): "${subj3} ___ ${verb.obj} ${freq}."`;
      answer = verb.v1Third;
      wrong = [verb.v1, verb.vIng, verb.v2];
      explanation = `ב-Present Simple (הרגל קבוע: ${freq}) עם ${subj3} מוסיפים s/es לפועל ← ${verb.v1Third}.`;
    } else if (mode === 2) {
      // Past Simple (Yesterday / Last week)
      const timeWord = pickRandom(['Yesterday', 'Last week', 'Two days ago', 'Last night']);
      prompt = `השלם בזמן עבר: "${timeWord}, ${subj3} ___ ${verb.obj}."`;
      answer = verb.v2;
      wrong = [verb.v1, verb.v1Third, verb.vIng];
      explanation = `${timeWord} מציין זמן עבר (Past Simple). צורת העבר של ${verb.v1} (${verb.he}) היא ${verb.v2}.`;
    } else if (mode === 3) {
      // Past Simple Negative (didn't + V1)
      prompt = `השלם בשלילה בעבר: "${subj3} didn't ___ ${verb.obj} yesterday."`;
      answer = verb.v1;
      wrong = [verb.v2, verb.v1Third, verb.vIng];
      explanation = `אחרי didn't הפועל תמיד חוזר לצורת הבסיס (V1) ← ${verb.v1}!`;
    } else {
      // Question in Present Simple (Do / Does)
      const usePlural = Math.random() < 0.45;
      const subj = usePlural ? subjP.toLowerCase() : subj3;
      const displaySubj = subj === 'he' || subj === 'she' || subj === 'we' || subj === 'they' || subj === 'you' ? subj : subj3;
      prompt = `השלם שאלה בהווה: "___ ${displaySubj} ${verb.v1} ${verb.obj} every week?"`;
      answer = usePlural ? 'Do' : 'Does';
      wrong = [usePlural ? 'Does' : 'Do', 'Is', 'Are'];
      explanation = usePlural
        ? `בשאלה ב-Present Simple עם ${displaySubj} שואלים ב-Do.`
        : `בשאלה ב-Present Simple עם ${displaySubj} (יחיד) שואלים ב-Does.`;
    }

    if (avoidPrompts.has(prompt) && attempt < 11) continue;
    const uniqueOpts = Array.from(new Set([answer, ...wrong])).slice(0, 4);
    while (uniqueOpts.length < 4) uniqueOpts.push('be');
    const mixed = shuffle(uniqueOpts);
    return {
      id: `eng_g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      subject: 'english',
      prompt,
      options: mixed,
      correctIndex: mixed.indexOf(answer),
      explanation,
      difficulty: lvl,
    };
  }

  // Fallback vocabulary item
  const fallback = pickRandom(vocabList);
  const distractors = shuffle(vocabList.filter((w) => w.en !== fallback.en)).slice(0, 3).map((w) => w.he);
  const mixed = shuffle([fallback.he, ...distractors]);
  return {
    id: `eng_f_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    subject: 'english',
    prompt: `מה הפירוש של המילה "${fallback.en}"?`,
    options: mixed,
    correctIndex: mixed.indexOf(fallback.he),
    explanation: `${fallback.en} = ${fallback.he}.`,
    difficulty: lvl,
  };
}
