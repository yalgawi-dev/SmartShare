'use client';

import { generateDynamicEnglishQuestion } from './kidsEnglishVocabBank';
import { generateThemedVocabQuestion, generateWeakWordReinforcementQuestion } from './kidsEnglishThemedVocab';
import { generateDynamicHebrewQuestion } from './kidsHebrewBank';
import {
  buildSmartRuleHint,
  KidsCustomVocabItem,
  selectActiveExamVocabPool,
} from './kidsExamPriorityEngine';

/**
 * Zero-Token Adaptive Study Engine for Kids Calendar (Duolingo × Apple Calendar).
 * - Infinite procedural Math generator across Grades 1–12 with 100% arithmetic accuracy & 0 AI cost.
 * - 500+ dynamic English Vocabulary & Procedural Grammar questions across Grades 1–12.
 * - 250+ dynamic Hebrew Opposites, Synonyms, Idioms, Roots, Binyanim & Numbers across Grades 1–12.
 * - Persistent 120-question Anti-Repeat Memory across sessions & Arena battles!
 */

const RECENT_PROMPTS_STORAGE_KEY = 'smartshare_kids_recent_prompts_v1';
const MAX_RECENT_HISTORY = 120;

function loadRecentPromptHistory(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_PROMPTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function recordRecentPrompts(prompts: string[]): void {
  if (typeof window === 'undefined' || prompts.length === 0) return;
  try {
    const existing = loadRecentPromptHistory();
    const merged = [...existing, ...prompts];
    const trimmed = merged.slice(-MAX_RECENT_HISTORY);
    window.localStorage.setItem(RECENT_PROMPTS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export type KidsGradeBand = 'g1_2' | 'g3_4' | 'g5_6' | 'g7_9' | 'g10_12';
export type KidsStudySubject = 'math' | 'english' | 'hebrew' | 'general' | 'mix' | 'mix_exams';

export interface KidsCustomStudyItem {
  id: string;
  /** Built-in key ('math' | 'english' | 'hebrew' | 'general') OR any custom subject added manually by Parent/Teacher */
  subjectKey: string;
  subjectLabel: string;
  /** 'all' = חומר כללי לכל הגילאים, OR specific grade band */
  gradeScope: 'all' | KidsGradeBand;
  question: string;
  answer: string;
  wrongOptions?: string[];
  addedAt: string;
}

export interface KidsStudyQuestion {
  id: string;
  subject: 'math' | 'english' | 'hebrew' | 'general';
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  /** Optional 12-year-old-friendly full-rule hint with `[[highlight]]` pills */
  hint?: string;
  difficulty: number;
}

export const GRADE_BAND_META: Record<KidsGradeBand, { label: string; short: string }> = {
  g1_2: { label: 'כיתות א׳–ב׳', short: 'א׳–ב׳' },
  g3_4: { label: 'כיתות ג׳–ד׳', short: 'ג׳–ד׳' },
  g5_6: { label: 'כיתות ה׳–ו׳', short: 'ה׳–ו׳' },
  g7_9: { label: 'חטיבה (ז׳–ט׳)', short: 'ז׳–ט׳' },
  g10_12: { label: 'תיכון (י׳–י״ב)', short: 'י׳–י״ב' },
};

export const STUDY_SUBJECT_META: Record<KidsStudySubject, { label: string; icon: string }> = {
  mix: { label: 'מיקס מכולם', icon: '🎲' },
  mix_exams: { label: 'מיקוד מבחנים', icon: '🎯' },
  math: { label: 'מתמטיקה', icon: '🔢' },
  english: { label: 'אנגלית ודקדוק', icon: '🇬🇧' },
  hebrew: { label: 'עברית ולשון', icon: '📖' },
  general: { label: 'ידע כללי', icon: '🌍' },
};

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildNumericOptions(answer: number, spread = 6, allowNegative = false): { options: string[]; correctIndex: number } {
  const set = new Set<number>([answer]);
  const deltas = [-spread, -3, -2, -1, 1, 2, 3, spread, 10, -10];
  let guard = 0;
  while (set.size < 4 && guard < 40) {
    guard++;
    const d = deltas[randInt(0, deltas.length - 1)] + randInt(-2, 2);
    const cand = answer + (d === 0 ? 1 : d);
    if (!allowNegative && cand < 0) continue;
    set.add(cand);
  }
  while (set.size < 4) {
    set.add(answer + set.size + 1);
  }
  const shuffled = shuffle(Array.from(set));
  return {
    options: shuffled.map((n) => String(n)),
    correctIndex: shuffled.indexOf(answer),
  };
}

/** Infinite Procedural Math Question Generator (0 AI tokens, 100% exact math!) */
export function generateMathQuestion(grade: KidsGradeBand, skillLevel = 2): KidsStudyQuestion {
  const lvl = Math.max(1, Math.min(5, Math.round(skillLevel)));
  const uid = `math_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  if (grade === 'g1_2') {
    const maxN = lvl <= 2 ? 20 : lvl === 3 ? 40 : 80;
    const mode = randInt(0, 2);
    if (mode === 0) {
      const a = randInt(3, maxN);
      const b = randInt(2, Math.max(5, Math.floor(maxN / 2)));
      const ans = a + b;
      const { options, correctIndex } = buildNumericOptions(ans, 4);
      return { id: uid, subject: 'math', prompt: `כמה זה ${a} + ${b}?`, options, correctIndex, explanation: `${a} ועוד ${b} שווה ${ans}.`, difficulty: lvl };
    }
    if (mode === 1) {
      const a = randInt(10, maxN);
      const b = randInt(2, a - 1);
      const ans = a - b;
      const { options, correctIndex } = buildNumericOptions(ans, 4);
      return { id: uid, subject: 'math', prompt: `כמה זה ${a} - ${b}?`, options, correctIndex, explanation: `${a} פחות ${b} שווה ${ans}.`, difficulty: lvl };
    }
    const target = randInt(10, Math.min(50, maxN));
    const a = randInt(2, target - 2);
    const ans = target - a;
    const { options, correctIndex } = buildNumericOptions(ans, 4);
    return { id: uid, subject: 'math', prompt: `איזה מספר חסר?  ${a} + ? = ${target}`, options, correctIndex, explanation: `כדי להגיע מ-${a} ל-${target} צריך להוסיף ${ans}.`, difficulty: lvl };
  }

  if (grade === 'g3_4') {
    const mode = randInt(0, 2);
    if (mode === 0) {
      const a = randInt(lvl <= 2 ? 2 : 4, lvl <= 3 ? 9 : 12);
      const b = randInt(2, lvl <= 2 ? 9 : 12);
      const ans = a * b;
      const { options, correctIndex } = buildNumericOptions(ans, a);
      return { id: uid, subject: 'math', prompt: `כמה זה ${a} × ${b}?`, options, correctIndex, explanation: `${a} כפול ${b} שווה ${ans}.`, difficulty: lvl };
    }
    if (mode === 1) {
      const b = randInt(2, lvl <= 2 ? 7 : 10);
      const ans = randInt(2, lvl <= 3 ? 10 : 12);
      const a = b * ans;
      const { options, correctIndex } = buildNumericOptions(ans, 3);
      return { id: uid, subject: 'math', prompt: `כמה זה ${a} ÷ ${b}?`, options, correctIndex, explanation: `${a} לחלק ל-${b} שווה ${ans}, כי ${b} × ${ans} = ${a}.`, difficulty: lvl };
    }
    const a = randInt(2, 6);
    const b = randInt(3, 8);
    const c = randInt(5, 20);
    const ans = a * b + c;
    const { options, correctIndex } = buildNumericOptions(ans, 6);
    return { id: uid, subject: 'math', prompt: `פתור לפי סדר פעולות:  ${c} + ${a} × ${b}`, options, correctIndex, explanation: `קודם כפל: ${a}×${b}=${a * b}, ואז ${a * b}+${c}=${ans}.`, difficulty: lvl };
  }

  if (grade === 'g5_6') {
    const mode = randInt(0, 5);
    if (mode === 0) {
      const pctChoices = lvl <= 2 ? [10, 25, 50] : [10, 20, 25, 30, 50, 75];
      const pct = pctChoices[randInt(0, pctChoices.length - 1)];
      const base = randInt(2, 12) * 20;
      const ans = Math.round((base * pct) / 100);
      const { options, correctIndex } = buildNumericOptions(ans, 10);
      return { id: uid, subject: 'math', prompt: `כמה הם ${pct}% מתוך ${base}?`, options, correctIndex, explanation: `${pct}% מתוך ${base} הם ${base} × ${pct}/100 = ${ans}.`, difficulty: lvl };
    }
    if (mode === 1) {
      const w = randInt(4, 14);
      const h = randInt(3, 11);
      const askPerimeter = randInt(0, 1) === 0;
      const ans = askPerimeter ? 2 * (w + h) : w * h;
      const { options, correctIndex } = buildNumericOptions(ans, 6);
      return {
        id: uid,
        subject: 'math',
        prompt: askPerimeter
          ? `מה ההיקף של מלבן שצלעותיו ${w} ס״מ ו-${h} ס״מ?`
          : `מה השטח של מלבן שצלעותיו ${w} ס״מ ו-${h} ס״מ?`,
        options,
        correctIndex,
        explanation: askPerimeter
          ? `היקף מלבן = 2 × (${w} + ${h}) = ${ans} ס״מ.`
          : `שטח מלבן = ${w} × ${h} = ${ans} סמ״ר.`,
        difficulty: lvl,
      };
    }
    if (mode === 2) {
      const a = randInt(2, 6);
      const b = randInt(3, 9);
      const c = randInt(2, 5);
      const ans = a * (b + c);
      const { options, correctIndex } = buildNumericOptions(ans, 6);
      return { id: uid, subject: 'math', prompt: `חשב:  ${a} × (${b} + ${c})`, options, correctIndex, explanation: `קודם סוגריים: ${b}+${c}=${b + c}, ואז ${a}×${b + c}=${ans}.`, difficulty: lvl };
    }
    if (mode === 3) {
      // Fractions of a whole number (e.g., 3/4 of 32)
      const denom = [3, 4, 5, 6, 8][randInt(0, 4)];
      const numer = randInt(1, denom - 1);
      const unit = randInt(3, 12);
      const total = denom * unit;
      const ans = numer * unit;
      const { options, correctIndex } = buildNumericOptions(ans, 5);
      return {
        id: uid,
        subject: 'math',
        prompt: `כמה הם ${numer}/${denom} מתוך ${total}?`,
        options,
        correctIndex,
        explanation: `מחלקים ${total} ב-${denom} (= ${unit}) וכופלים ב-${numer} ← ${ans}.`,
        difficulty: lvl,
      };
    }
    if (mode === 4) {
      // Average (mean) of 3 numbers
      const avg = randInt(10, 45);
      const d1 = randInt(2, 8);
      const d2 = randInt(1, 6);
      const n1 = avg - d1;
      const n2 = avg + d2;
      const n3 = avg + (d1 - d2);
      const { options, correctIndex } = buildNumericOptions(avg, 5);
      return {
        id: uid,
        subject: 'math',
        prompt: `מה הממוצע של המספרים: ${n1}, ${n2}, ${n3}?`,
        options,
        correctIndex,
        explanation: `סכום המספרים הוא ${n1 + n2 + n3}. מחלקים ב-3 ומקבלים ממוצע ${avg}.`,
        difficulty: lvl,
      };
    }
    // Money / Speed Word Problem
    const unitPrice = randInt(6, 18);
    const qty = randInt(3, 7);
    const paid = Math.ceil((unitPrice * qty + 5) / 10) * 10 + 10;
    const ans = paid - unitPrice * qty;
    const { options, correctIndex } = buildNumericOptions(ans, 6);
    return {
      id: uid,
      subject: 'math',
      prompt: `קנית ${qty} פריטים ב-${unitPrice} ₪ כל אחד ושילמת ${paid} ₪. כמה עודף תקבל?`,
      options,
      correctIndex,
      explanation: `העלות היא ${qty} × ${unitPrice} = ${qty * unitPrice} ₪, לכן העודף הוא ${paid} - ${qty * unitPrice} = ${ans} ₪.`,
      difficulty: lvl,
    };
  }

  if (grade === 'g7_9') {
    // Full Israeli Ministry of Education Middle School (חטיבת ביניים ז׳–ט׳) Math & Geometry Engine (11 modes!)
    const mode = randInt(0, 10);

    // 0: Linear equation ax + b = c
    if (mode === 0) {
      const a = randInt(2, lvl <= 2 ? 6 : 9);
      const x = randInt(lvl <= 2 ? 2 : -6, 12);
      const b = randInt(3, 18);
      const c = a * x + b;
      const { options, correctIndex } = buildNumericOptions(x, 3, true);
      return {
        id: uid,
        subject: 'math',
        prompt: `פתור את המשוואה:  ${a}x + ${b} = ${c}`,
        options,
        correctIndex,
        hint: `העבר את [[${b}]] לאגף השני בסימן הפוך, ואז חלק במקדם [[${a}]].`,
        explanation: `מעבירים אגף: ${a}x = ${c - b}, מחלקים ב-${a} ומקבלים x = ${x}.`,
        difficulty: lvl,
      };
    }

    // 1: Parentheses equation a(x - b) = c OR variable on both sides
    if (mode === 1) {
      if (randInt(0, 1) === 0) {
        const a = randInt(2, 5);
        const b = randInt(2, 7);
        const x = randInt(b + 1, b + 8);
        const c = a * (x - b);
        const { options, correctIndex } = buildNumericOptions(x, 3);
        return {
          id: uid,
          subject: 'math',
          prompt: `פתור משוואה עם סוגריים:  ${a}(x - ${b}) = ${c}`,
          options,
          correctIndex,
          hint: `פתח סוגריים בעזרת חוק הפילוג ([[${a}·x - ${a * b} = ${c}]]) או חלק קודם את שני האגפים ב-[${a}].`,
          explanation: `מחלקים ב-${a}: x - ${b} = ${x - b}, ולכן x = ${x}.`,
          difficulty: lvl,
        };
      }
      const x = randInt(2, 9);
      const a = randInt(4, 8);
      const d = randInt(2, a - 1);
      const b = randInt(2, 10);
      const e = (a - d) * x - b;
      const { options, correctIndex } = buildNumericOptions(x, 3);
      return {
        id: uid,
        subject: 'math',
        prompt: `פתור (משתנה בשני אגפים):  ${a}x - ${b} = ${d}x + ${e}`,
        options,
        correctIndex,
        hint: `רכז את ה-[[x]] באגף שמאל (${a - d}x) ואת המספרים החופשיים באגף ימין!`,
        explanation: `(${a} - ${d})x = ${e} + ${b} ← ${a - d}x = ${e + b} ← x = ${x}.`,
        difficulty: lvl,
      };
    }

    // 2: Geometry — Triangle Congruence (חפיפת משולשים: צ.ז.צ / ז.צ.ז / צ.צ.צ / ז.ז.ז לא משפט!)
    if (mode === 2) {
      const congruenceBank: Array<{ prompt: string; opts: string[]; ansIdx: number; hint: string; exp: string }> = [
        {
          prompt: '📐 חפיפת משולשים: בשני משולשים שתי צלעות שוות והזווית שביניהן שווה. לפי איזה משפט המשולשים חופפים?',
          opts: ['צ.ז.צ (צלע-זווית-צלע)', 'ז.צ.ז (זווית-צלע-זווית)', 'צ.צ.צ (צלע-צלע-צלע)', 'ז.ז.ז (זווית-זווית-זווית)'],
          ansIdx: 0,
          hint: 'שים לב לסדר הנתונים: [[צלע]] → [[זווית כלואה ביניהן]] → [[צלע]]!',
          exp: 'שתי צלעות והזווית הכלואה ביניהן = משפט חפיפה צ.ז.צ.',
        },
        {
          prompt: '📐 חפיפת משולשים: בשני משולשים שתי זוויות שוות והצלע שביניהן שווה. לפי איזה משפט הם חופפים?',
          opts: ['ז.צ.ז (זווית-צלע-זווית)', 'צ.ז.צ (צלע-זווית-צלע)', 'צ.צ.צ (צלע-צלע-צלע)', 'לא ניתן להוכיח חפיפה'],
          ansIdx: 0,
          hint: 'הצלע נמצאת בדיוק בין שתי הזוויות: [[זווית]] ← [[צלע]] ← [[זווית]]!',
          exp: 'שתי זוויות והצלע הכלואה ביניהן = משפט חפיפה ז.צ.ז.',
        },
        {
          prompt: '📐 חפיפת משולשים: כל שלוש הצלעות במשולש ABC שוות לשלוש הצלעות במשולש DEF. מהו משפט החפיפה?',
          opts: ['צ.צ.צ (צלע-צלע-צלע)', 'צ.ז.צ (צלע-זווית-צלע)', 'ז.צ.ז (זווית-צלע-זווית)', 'ז.ז.ז'],
          ansIdx: 0,
          hint: 'נתונות לנו [[3 צלעות]] שוות בהתאמה ללא זוויות.',
          exp: 'שלוש צלעות שוות בהתאמה = משפט חפיפה צ.צ.צ.',
        },
        {
          prompt: '📐 חפיפת משולשים: בשני משולשים כל 3 הזוויות שוות (60°, 60°, 60°), אך אין נתון על הצלעות. האם הם בהכרח חופפים?',
          opts: ['לא! ז.ז.ז מוכיח דמיון בלבד, לא חפיפה', 'כן, לפי משפט ז.ז.ז', 'כן, לפי משפט צ.צ.צ', 'רק אם הם משולשים חדי-זווית'],
          ansIdx: 0,
          hint: 'דמיין משולש קטן ומשולש ענק עם אותן זוויות — [[ז.ז.ז]] אינו משפט חפיפה!',
          exp: 'משולשים עם זוויות שוות יכולים להיות בגדלים שונים (דומים אך לא חופפים).',
        },
        {
          prompt: '📐 נתון ΔABC ≅ ΔDEF (משולשים חופפים). אם AB = 9 ס״מ ו-∠B = 50°, מה נכון בהכרח?',
          opts: ['DE = 9 ס״מ וגם ∠E = 50°', 'EF = 9 ס״מ וגם ∠D = 50°', 'DF = 9 ס״מ וגם ∠F = 50°', 'אי אפשר לדעת בלי ציור'],
          ansIdx: 0,
          hint: 'בכתיב החפיפה [[ΔABC ≅ ΔDEF]] סדר האותיות קובע התאמה: A↔D, [[B↔E]], C↔F!',
          exp: 'מול AB נמצאת הצלע DE (9 ס״מ), ומול הזווית B נמצאת הזווית E (50°).',
        },
      ];
      const item = congruenceBank[randInt(0, congruenceBank.length - 1)];
      const tagged = item.opts.map((text, i) => ({ text, ok: i === item.ansIdx }));
      const sh = shuffle(tagged);
      return {
        id: uid,
        subject: 'math',
        prompt: item.prompt,
        options: sh.map((x) => x.text),
        correctIndex: sh.findIndex((x) => x.ok),
        hint: item.hint,
        explanation: item.exp,
        difficulty: lvl,
      };
    }

    // 3: Geometry — Triangle Angle Sum (180°) & Isosceles Triangle (משולש שווה-שוקיים)
    if (mode === 3) {
      if (randInt(0, 1) === 0) {
        const a1 = randInt(35, 85);
        const a2 = randInt(30, 125 - a1);
        const ans = 180 - a1 - a2;
        const { options, correctIndex } = buildNumericOptions(ans, 10);
        return {
          id: uid,
          subject: 'math',
          prompt: `📐 במשולש נתונות שתי זוויות: ${a1}° ו-${a2}°. מה גודל הזווית השלישית (במעלות)?`,
          options: options.map((o) => `${o}°`),
          correctIndex,
          hint: `כלל ברזל בגאומטריה: סכום הזוויות בכל משולש הוא תמיד [[180°]]!`,
          explanation: `180° - (${a1}° + ${a2}°) = ${ans}°.`,
          difficulty: lvl,
        };
      }
      const head = [40, 50, 60, 70, 80, 100, 120][randInt(0, 6)];
      const baseAngle = (180 - head) / 2;
      const { options, correctIndex } = buildNumericOptions(baseAngle, 10);
      return {
        id: uid,
        subject: 'math',
        prompt: `📐 במשולש שווה־שוקיים זווית הראש היא ${head}°. מה גודל כל אחת מזוויות הבסיס?`,
        options: options.map((o) => `${o}°`),
        correctIndex,
        hint: `במשולש שווה־שוקיים [[זוויות הבסיס שוות]]! חשב (180° - ${head}°) וחלק ב-[[2]].`,
        explanation: `(180° - ${head}°) ÷ 2 = ${baseAngle}°.`,
        difficulty: lvl,
      };
    }

    // 4: Geometry — Adjacent / Vertical / Parallel-Line Angles (זוויות צמודות, קודקודיות ומקבילים)
    if (mode === 4) {
      const a = randInt(35, 135);
      const askSupp = randInt(0, 1) === 0;
      const ans = askSupp ? 180 - a : a;
      const { options, correctIndex } = buildNumericOptions(ans, 15);
      return {
        id: uid,
        subject: 'math',
        prompt: askSupp
          ? `📐 שתי זוויות צמודות על קו ישר. אם האחת היא ${a}°, מה גודל הזווית השנייה?`
          : `📐 בין שני ישרים מקבילים נחתכות זוויות מתחלפות. אם האחת היא ${a}°, מה גודל הזווית המתחלפת לה?`,
        options: options.map((o) => `${o}°`),
        correctIndex,
        hint: askSupp
          ? `סכום זוויות צמודות על ישר אחד הוא תמיד [[180°]]!`
          : `בין ישרים מקבילים, זוויות מתחלפות (צורת Z) הן תמיד [[שוות]]!`,
        explanation: askSupp ? `180° - ${a}° = ${ans}°.` : `זוויות מתחלפות בין מקבילים שוות, לכן ${ans}°.`,
        difficulty: lvl,
      };
    }

    // 5: Geometry — Pythagorean Theorem (משפט פיתגורס)
    if (mode === 5) {
      const triples: Array<[number, number, number]> = [
        [3, 4, 5],
        [6, 8, 10],
        [5, 12, 13],
        [9, 12, 15],
        [8, 15, 17],
      ];
      const [a, b, c] = triples[randInt(0, triples.length - 1)];
      const { options, correctIndex } = buildNumericOptions(c, 3);
      return {
        id: uid,
        subject: 'math',
        prompt: `📐 משפט פיתגורס: במשולש ישר־זווית הניצבים הם ${a} ס״מ ו-${b} ס״מ. מה אורך היתר?`,
        options: options.map((o) => `${o} ס״מ`),
        correctIndex,
        hint: `נוסחת פיתגורס: [[a² + b² = c²]] → חשב ${a}² + ${b}² = ${a * a + b * b} והוצא שורש!`,
        explanation: `${a}² + ${b}² = ${a * a} + ${b * b} = ${c * c}, והשורש של ${c * c} הוא ${c} ס״מ.`,
        difficulty: lvl,
      };
    }

    // 6: Linear Function y = mx + b (פונקציה קווית: שיפוע / חיתוך / הצבה)
    if (mode === 6) {
      const m = [2, 3, 4, -2, -3][randInt(0, 4)];
      const b = randInt(-6, 9);
      const xVal = randInt(2, 5);
      const yVal = m * xVal + b;
      const bStr = b >= 0 ? `+ ${b}` : `- ${Math.abs(b)}`;
      const { options, correctIndex } = buildNumericOptions(yVal, 4, true);
      return {
        id: uid,
        subject: 'math',
        prompt: `📈 בפונקציה הקווית  y = ${m}x ${bStr}  — מה הערך של y כאשר x = ${xVal}?`,
        options,
        correctIndex,
        hint: `הצב [[x = ${xVal}]] במקום x: חשב (${m} × ${xVal}) ${bStr}.`,
        explanation: `y = ${m} × ${xVal} ${bStr} = ${m * xVal} ${bStr} = ${yVal}.`,
        difficulty: lvl,
      };
    }

    // 7: Geometry Area of Triangle & Trapezoid (שטח משולש וטרפז)
    if (mode === 7) {
      if (randInt(0, 1) === 0) {
        const base = randInt(4, 14) * 2;
        const h = randInt(3, 10);
        const ans = (base * h) / 2;
        const { options, correctIndex } = buildNumericOptions(ans, 8);
        return {
          id: uid,
          subject: 'math',
          prompt: `📐 מהו השטח של משולש שבסיסו ${base} ס״מ והגובה לבסיס הוא ${h} ס״מ?`,
          options: options.map((o) => `${o} סמ״ר`),
          correctIndex,
          hint: `שטח משולש = [[(בסיס × גובה) ÷ 2]] — אל תשכח לחלק ב-2!`,
          explanation: `(${base} × ${h}) ÷ 2 = ${ans} סמ״ר.`,
          difficulty: lvl,
        };
      }
      const a = randInt(4, 10);
      const b = a + randInt(2, 8);
      const h = randInt(2, 6) * 2;
      const ans = ((a + b) * h) / 2;
      const { options, correctIndex } = buildNumericOptions(ans, 10);
      return {
        id: uid,
        subject: 'math',
        prompt: `📐 מהו השטח של טרפז שבסיסיו ${a} ס״מ ו-${b} ס״מ וגובהו ${h} ס״מ?`,
        options: options.map((o) => `${o} סמ״ר`),
        correctIndex,
        hint: `שטח טרפז = [[(סכום הבסיסים × גובה) ÷ 2]]!`,
        explanation: `((${a} + ${b}) × ${h}) ÷ 2 = ${ans} סמ״ר.`,
        difficulty: lvl,
      };
    }

    // 8: Exponents & Square Roots (חוקי חזקות ושורשים)
    if (mode === 8) {
      if (randInt(0, 1) === 0) {
        const p1 = randInt(2, 5);
        const p2 = randInt(2, 5);
        const ans = p1 + p2;
        const { options, correctIndex } = buildNumericOptions(ans, 2);
        return {
          id: uid,
          subject: 'math',
          prompt: `חוקי חזקות:  2^${p1} × 2^${p2} = 2^?  (מה המעריך החסר?)`,
          options,
          correctIndex,
          hint: `בכפל חזקות בעלות אותו בסיס [[מחברים את המעריכים]] (${p1} + ${p2})!`,
          explanation: `2^${p1} × 2^${p2} = 2^(${p1}+${p2}) = 2^${ans}.`,
          difficulty: lvl,
        };
      }
      const base = randInt(4, 15);
      const sq = base * base;
      const { options, correctIndex } = buildNumericOptions(base, 3);
      return {
        id: uid,
        subject: 'math',
        prompt: `מהו השורש הריבועי של ${sq}  (√${sq})?`,
        options,
        correctIndex,
        hint: `איזה מספר כפול עצמו נותן [[${sq}]]?`,
        explanation: `${base} × ${base} = ${sq}, לכן √${sq} = ${base}.`,
        difficulty: lvl,
      };
    }

    // 9: Signed Numbers (מספרים מכוונים)
    if (mode === 9) {
      const a = randInt(-12, -2);
      const b = randInt(-9, 12);
      const ans = a * b;
      const { options, correctIndex } = buildNumericOptions(ans, 8, true);
      return {
        id: uid,
        subject: 'math',
        prompt: `חשב עם מספרים מכוונים:  (${a}) × (${b})`,
        options,
        correctIndex,
        hint: `כלל הסימנים: [[מינוס × מינוס = פלוס]], [[מינוס × פלוס = מינוס]]!`,
        explanation: `מכפלת (${a}) ב-(${b}) שווה ${ans}.`,
        difficulty: lvl,
      };
    }

    // 10: Percentages / Discount (אחוזים והנחות)
    const origPrice = [80, 100, 120, 150, 200, 250, 300][randInt(0, 6)];
    const discPct = [10, 20, 25, 30, 50][randInt(0, 4)];
    const finalPrice = Math.round(origPrice * (1 - discPct / 100));
    const { options, correctIndex } = buildNumericOptions(finalPrice, 15);
    return {
      id: uid,
      subject: 'math',
      prompt: `מוצר עולה ${origPrice} ₪ ויש עליו ${discPct}% הנחה. כמה נשלם אחרי ההנחה?`,
      options: options.map((o) => `${o} ₪`),
      correctIndex,
      hint: `חשב קודם ${discPct}% מ-${origPrice} (= ${(origPrice * discPct) / 100} ₪) והפחת מהמחיר המקורי!`,
      explanation: `ההנחה היא ${(origPrice * discPct) / 100} ₪, לכן המחיר הסופי הוא ${origPrice} - ${(origPrice * discPct) / 100} = ${finalPrice} ₪.`,
      difficulty: lvl,
    };
  }

  // g10_12 (High School)
  const mode = randInt(0, 2);
  if (mode === 0) {
    const x1 = randInt(1, 5);
    const m = randInt(-4, 6) || 2;
    const dx = randInt(2, 5);
    const x2 = x1 + dx;
    const y1 = randInt(-3, 7);
    const y2 = y1 + m * dx;
    const { options, correctIndex } = buildNumericOptions(m, 3, true);
    return {
      id: uid,
      subject: 'math',
      prompt: `מה שיפוע הישר העובר דרך הנקודות (${x1},${y1}) ו-(${x2},${y2})?`,
      options,
      correctIndex,
      explanation: `m = (${y2} - ${y1}) / (${x2} - ${x1}) = ${y2 - y1}/${dx} = ${m}.`,
      difficulty: lvl,
    };
  }
  if (mode === 1) {
    const r = randInt(2, 9);
    const sq = r * r;
    const { options, correctIndex } = buildNumericOptions(r, 3);
    return {
      id: uid,
      subject: 'math',
      prompt: `מהו הפתרון החיובי של המשוואה x² - ${sq} = 0?`,
      options,
      correctIndex,
      explanation: `x² = ${sq}, לכן הפתרון החיובי הוא x = ${r}.`,
      difficulty: lvl,
    };
  }
  const orig = randInt(2, 8) * 50;
  const pct = [10, 20, 25][randInt(0, 2)];
  const ans = Math.round(orig * (1 - pct / 100));
  const { options, correctIndex } = buildNumericOptions(ans, 20);
  return {
    id: uid,
    subject: 'math',
    prompt: `מוצר עולה ${orig} ₪ ויש עליו ${pct}% הנחה. מה המחיר החדש?`,
    options,
    correctIndex,
    explanation: `ההנחה היא ${Math.round((orig * pct) / 100)} ₪, לכן המחיר החדש הוא ${ans} ₪.`,
    difficulty: lvl,
  };
}

interface StaticBankItem {
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  hint?: string;
  explanation: string;
  difficulty: number;
}

const ENGLISH_BANK: Record<KidsGradeBand, StaticBankItem[]> = {
  g1_2: [
    { prompt: 'מה הפירוש של המילה "Apple"?', options: ['תפוח', 'בננה', 'כלב', 'ספר'], correctIndex: 0, explanation: 'Apple באנגלית זה תפוח 🍎.', difficulty: 1 },
    { prompt: 'מה הפירוש של המילה "Blue"?', options: ['אדום', 'כחול', 'ירוק', 'צהוב'], correctIndex: 1, explanation: 'Blue זה הצבע כחול 💙.', difficulty: 1 },
    { prompt: 'איך אומרים "כלב" באנגלית?', options: ['Cat', 'Bird', 'Dog', 'Fish'], correctIndex: 2, explanation: 'Dog = כלב 🐶.', difficulty: 1 },
    { prompt: 'איך אומרים "שמש" באנגלית?', options: ['Moon', 'Star', 'Rain', 'Sun'], correctIndex: 3, explanation: 'Sun = שמש ☀️.', difficulty: 2 },
    { prompt: 'מה המספר "Seven"?', options: ['5', '6', '7', '8'], correctIndex: 2, explanation: 'Seven הוא המספר 7.', difficulty: 2 },
    { prompt: 'מה הפירוש של המילה "Water"?', options: ['חלב', 'מים', 'מיץ', 'לחם'], correctIndex: 1, explanation: 'Water = מים 💧.', difficulty: 1 },
    { prompt: 'איך אומרים "ספר" באנגלית?', options: ['Pen', 'Bag', 'Book', 'Desk'], correctIndex: 2, explanation: 'Book = ספר 📖.', difficulty: 1 },
    { prompt: 'מה הפירוש של "Happy"?', options: ['עצוב', 'שמח', 'עייף', 'רעב'], correctIndex: 1, explanation: 'Happy = שמח 😊.', difficulty: 2 },
  ],
  g3_4: [
    { prompt: 'השלם: "She ___ a student."', options: ['am', 'is', 'are', 'be'], correctIndex: 1, explanation: 'עם He/She/It משתמשים ב-is.', difficulty: 1 },
    { prompt: 'מה הפירוש של "Library"?', options: ['ספרייה', 'מסעדה', 'בית חולים', 'חנות'], correctIndex: 0, explanation: 'Library = ספרייה 📚.', difficulty: 2 },
    { prompt: 'איך אומרים "מחר" באנגלית?', options: ['Yesterday', 'Today', 'Tomorrow', 'Morning'], correctIndex: 2, explanation: 'Tomorrow = מחר.', difficulty: 2 },
    { prompt: 'השלם: "They ___ playing football now."', options: ['is', 'am', 'are', 'was'], correctIndex: 2, explanation: 'עם They משתמשים ב-are.', difficulty: 2 },
    { prompt: 'מה ההפך של "Fast"?', options: ['Big', 'Slow', 'Tall', 'Happy'], correctIndex: 1, explanation: 'ההפך ממהיר (Fast) הוא איטי (Slow).', difficulty: 1 },
    { prompt: 'מה הפירוש של "Breakfast"?', options: ['ארוחת בוקר', 'ארוחת ערב', 'הפסקה', 'שיעור'], correctIndex: 0, explanation: 'Breakfast = ארוחת בוקר 🥞.', difficulty: 2 },
    { prompt: 'איך אומרים "חבר" באנגלית?', options: ['Family', 'Teacher', 'Friend', 'Neighbor'], correctIndex: 2, explanation: 'Friend = חבר/ה.', difficulty: 1 },
    { prompt: 'השלם: "I ___ got a new bike."', options: ['has', 'have', 'am', 'is'], correctIndex: 1, explanation: 'עם I/You/We/They משתמשים ב-have.', difficulty: 2 },
  ],
  g5_6: [
    {
      prompt: 'השלם בזמן עבר: "Yesterday I ___ to the park."',
      options: ['go', 'went', 'going', 'goes'],
      correctIndex: 1,
      hint: 'שים לב למילה Yesterday (אתמול) — היא מספרת שהפעולה קרתה בעבר! לכן הפועל go (הולך) הופך לצורת העבר שלו.',
      explanation: 'תרגום מלא: "אתמול הלכתי לפארק." • go = ללכת, went = הלכתי (צורת העבר של go).',
      difficulty: 2,
    },
    { prompt: 'מה הפירוש של "Environment"?', options: ['סביבה', 'ממשלה', 'הרפתקה', 'תערוכה'], correctIndex: 0, explanation: 'Environment = סביבה 🌍.', difficulty: 3 },
    {
      prompt: 'השלם: "He ___ his homework every afternoon."',
      options: ['do', 'doing', 'does', 'done'],
      correctIndex: 2,
      hint: 'שים לב למילים every afternoon (כל אחר הצהריים) = הרגל קבוע! עם He / She / It הפועל do מקבל es.',
      explanation: 'תרגום מלא: "הוא מכין את שיעורי הבית שלו כל אחר הצהריים." • עם He/She/It כותבים does.',
      difficulty: 2,
    },
    { prompt: 'מה הפירוש של "Excited"?', options: ['עייף', 'נרגש', 'משועמם', 'כועס'], correctIndex: 1, explanation: 'Excited = נרגש / מתלהב.', difficulty: 2 },
    { prompt: 'איזו מילה היא ההפך מ-"Polite"?', options: ['Kind', 'Smart', 'Rude', 'Brave'], correctIndex: 2, explanation: 'ההפך ממנומס (Polite) הוא גס רוח (Rude).', difficulty: 3 },
    { prompt: 'מה הפירוש של "Dangerous"?', options: ['בטוח', 'מסוכן', 'יקר', 'מפורסם'], correctIndex: 1, explanation: 'Dangerous = מסוכן ⚠️.', difficulty: 2 },
    {
      prompt: 'השלם: "This book is ___ than that one."',
      options: ['good', 'better', 'best', 'more good'],
      correctIndex: 1,
      hint: 'שים לב למילה than (מאשר) — משווים פה בין שני ספרים (הספר הזה מול ההוא). כשמשווים בין שניים אומרים "טוב יותר" (לא "הכי טוב" ולא more good!).',
      explanation: 'תרגום מלא: "הספר הזה טוב יותר מאשר הספר ההוא." • good = טוב, better = טוב יותר, than = מאשר.',
      difficulty: 3,
    },
    { prompt: 'מה הפירוש של "Decision"?', options: ['שאלה', 'החלטה', 'הזמנה', 'הסבר'], correctIndex: 1, explanation: 'Decision = החלטה.', difficulty: 3 },
  ],
  g7_9: [
    { prompt: 'השלם: "If it rains tomorrow, we ___ stay home."', options: ['would', 'will', 'stayed', 'are'], correctIndex: 1, explanation: 'ב-First Conditional משתמשים ב-will בחלק התוצאה.', difficulty: 3 },
    { prompt: 'מה הפירוש של "Achievement"?', options: ['כישלון', 'הסכם', 'הישג', 'אחריות'], correctIndex: 2, explanation: 'Achievement = הישג 🏆.', difficulty: 2 },
    { prompt: 'השלם: "She has lived here ___ 2019."', options: ['for', 'since', 'during', 'from'], correctIndex: 1, explanation: 'לפני נקודת זמן מדויקת (שנה) משתמשים ב-since.', difficulty: 3 },
    { prompt: 'מה המילה הנרדפת ל-"Essential"?', options: ['Optional', 'Necessary', 'Rare', 'Simple'], correctIndex: 1, explanation: 'Essential = חיוני / הכרחי (Necessary).', difficulty: 3 },
    { prompt: 'השלם בסביל: "The cake ___ by my mom."', options: ['baked', 'was baked', 'baking', 'is bake'], correctIndex: 1, explanation: 'סביל בעבר: was/were + V3 → was baked.', difficulty: 4 },
    { prompt: 'מה הפירוש של "Encourage"?', options: ['לאכזב', 'לעודד', 'להתעלם', 'לדחות'], correctIndex: 1, explanation: 'Encourage = לעודד / לחזק.', difficulty: 3 },
    { prompt: 'מה הפירוש של "Responsibility"?', options: ['אחריות', 'הזדמנות', 'סקרנות', 'מציאות'], correctIndex: 0, explanation: 'Responsibility = אחריות.', difficulty: 3 },
    { prompt: 'השלם: "While I ___ walking home, I met Dan."', options: ['am', 'was', 'were', 'have'], correctIndex: 1, explanation: 'Past Progressive עם I: was + V-ing.', difficulty: 3 },
  ],
  g10_12: [
    { prompt: 'השלם: "Despite ___ tired, he finished the project."', options: ['he was', 'being', 'to be', 'of being'], correctIndex: 1, explanation: 'אחרי Despite מגיע שם עצם או פועל ב-ing (being).', difficulty: 4 },
    { prompt: 'מה הפירוש של "Inevitable"?', options: ['בלתי נמנע', 'בלתי נראה', 'זמני', 'שנוי במחלוקת'], correctIndex: 0, explanation: 'Inevitable = בלתי נמנע.', difficulty: 3 },
    { prompt: 'השלם: "Had I known earlier, I ___ helped you."', options: ['will have', 'would have', 'had', 'would'], correctIndex: 1, explanation: 'Third Conditional: Had + V3 ... would have + V3.', difficulty: 5 },
    { prompt: 'מה המילה הנרדפת ל-"Ambiguous"?', options: ['Clear', 'Unclear', 'Brief', 'Accurate'], correctIndex: 1, explanation: 'Ambiguous = דו-משמעי / לא ברור (Unclear).', difficulty: 4 },
    { prompt: 'מה הפירוש של "Resilient"?', options: ['שביר', 'עמיד ומתאושש מהר', 'אדיש', 'מהסס'], correctIndex: 1, explanation: 'Resilient = חסין / בעל חוסן נפשי.', difficulty: 4 },
    { prompt: 'מה הפירוש של "Substantial"?', options: ['זניח', 'משמעותי / ניכר', 'מזויף', 'חלקי'], correctIndex: 1, explanation: 'Substantial = משמעותי, גדול ומהותי.', difficulty: 4 },
    { prompt: 'מה הפירוש של "Consequence"?', options: ['סיבה', 'תוצאה / השלכה', 'הנחה', 'יתרון'], correctIndex: 1, explanation: 'Consequence = תוצאה או השלכה.', difficulty: 3 },
    { prompt: 'השלם: "Neither Tom nor his friends ___ coming."', options: ['is', 'are', 'was', 'has'], correctIndex: 1, explanation: 'ב-Neither...nor הפועל מתאים לנושא הקרוב אליו (friends → are).', difficulty: 5 },
  ],
};

const HEBREW_BANK: Record<KidsGradeBand, StaticBankItem[]> = {
  g1_2: [
    { prompt: 'מהי המילה ההפוכה ל״גבוה״?', options: ['רחב', 'נמוך', 'ארוך', 'חזק'], correctIndex: 1, explanation: 'ההפך מגבוה הוא נמוך.', difficulty: 1 },
    { prompt: 'איזו מילה היא ברבים של ״ספר״?', options: ['ספרות', 'ספרים', 'ספרייה', 'סופרים'], correctIndex: 1, explanation: 'ספר אחד → הרבה ספרים.', difficulty: 1 },
    { prompt: 'באיזו אות מתחילה המילה ״כדור״?', options: ['ק׳', 'כ׳', 'ח׳', 'ג׳'], correctIndex: 1, explanation: 'כותבים כדור באות כ׳.', difficulty: 1 },
    { prompt: 'מהי המילה הנרדפת ל״שמח״?', options: ['עצוב', 'עליז', 'עייף', 'כועס'], correctIndex: 1, explanation: 'עליז ומאושר הן מילים נרדפות לשמח.', difficulty: 2 },
  ],
  g3_4: [
    { prompt: 'מהו השורש של המילה ״מַכְתֵּבָה״?', options: ['כ-ת-ב', 'מ-כ-ת', 'ת-ב-ה', 'כ-ב-ת'], correctIndex: 0, explanation: 'השורש הוא כ-ת-ב (כמו לכתוב, מכתב).', difficulty: 2 },
    { prompt: 'מה פירוש הביטוי ״יצא מגדרו״?', options: ['הלך לטייל', 'התלהב או התאמץ מאוד', 'כעס מאוד', 'שכח משהו'], correctIndex: 1, explanation: 'יצא מגדרו = התלהב או השתדל מעל ומעבר.', difficulty: 2 },
    { prompt: 'איך אומרים נכון? ״יש לי ___ ספרים״', options: ['שלוש', 'שלושה', 'שלושת', 'שליש'], correctIndex: 1, explanation: 'ספר הוא זכר, לכן אומרים שלושה ספרים.', difficulty: 2 },
    { prompt: 'מהי המילה הנרדפת ל״אמיץ״?', options: ['פחדן', 'נועז', 'זריז', 'שקט'], correctIndex: 1, explanation: 'נועז הוא מילה נרדפת לאמיץ.', difficulty: 2 },
  ],
  g5_6: [
    { prompt: 'מה פירוש הביטוי ״טמן ידו בצלחת״?', options: ['אכל מהר', 'התעצל ולא עשה כלום', 'עזר לחברים', 'בישל ארוחה'], correctIndex: 1, explanation: 'טמן ידו בצלחת = התעצל ונמנע מעבודה.', difficulty: 3 },
    { prompt: 'איך אומרים נכון בעברית תקנית?', options: ['שתי שקל', 'שני שקלים', 'שתיים שקלים', 'שני שקל'], correctIndex: 1, explanation: 'שקל הוא זכר → שני שקלים.', difficulty: 2 },
    { prompt: 'מהו פירוש המילה ״התמיד״?', options: ['הפסיק באמצע', 'המשיך בעקביות בלי לוותר', 'שינה דעה', 'המתין בתור'], correctIndex: 1, explanation: 'התמיד = פעל בעקביות ובנחישות.', difficulty: 2 },
    { prompt: 'מה פירוש הביטוי ״על קצה המזלג״?', options: ['בפירוט רב', 'בקצרה ובאופן חלקי', 'בטעות', 'ברעב גדול'], correctIndex: 1, explanation: 'על קצה המזלג = סקירה קצרה בלבד.', difficulty: 3 },
  ],
  g7_9: [
    { prompt: 'מהו שם המספר התקני ל-״8 מחברות״?', options: ['שמונה (בזכר)', 'שמונה (בנקבה — שְׁמוֹנֶה)', 'שמונת', 'שמינית'], correctIndex: 1, explanation: 'מחברת אחת (נקבה) → שְׁמוֹנֶה מחברות.', difficulty: 3 },
    { prompt: 'מה פירוש הביטוי ״קפא על שמריו״?', options: ['התרגש מאוד', 'לא התקדם ולא התחדש', 'הצליח בגדול', 'עבד בקור'], correctIndex: 1, explanation: 'קפא על שמריו = נשאר במקום בלי להתפתח.', difficulty: 3 },
    { prompt: 'איזה בניין הוא הפועל ״הִתְלַבֵּשׁ״?', options: ['פעל', 'הפעיל', 'התפעל', 'נפעל'], correctIndex: 2, explanation: 'הִתְלַבֵּשׁ הוא בבניין הִתְפַּעֵל (פעולה חוזרת).', difficulty: 3 },
    { prompt: 'מהי המילה הנרדפת ל״עקשן״?', options: ['ותרן', 'עיקש / עקבי', 'שלו', 'חולמני'], correctIndex: 1, explanation: 'עיקש הוא צורה ספרותית לעקשן.', difficulty: 2 },
  ],
  g10_12: [
    { prompt: 'איזו מילה אינה מאותו שורש?', options: ['מַשְׁמָעוּת', 'שְׁמוּעָה', 'מִשְׁמַעַת', 'שֶׁמֶשׁ'], correctIndex: 3, explanation: 'שמש היא משורש ש-מ-ש; השאר משורש ש-מ-ע.', difficulty: 3 },
    { prompt: 'מה פירוש הביטוי ״לא דובים ולא יער״?', options: ['הדבר לא היה ולא נברא', 'טיול בטבע', 'סכנה גדולה', 'סוד כמוס'], correctIndex: 0, explanation: 'לא דובים ולא יער = סיפור מומצא לחלוטין.', difficulty: 3 },
    { prompt: 'איך אומרים נכון? ״___ תלמידים השתתפו״ (11)', options: ['אחת עשרה', 'אחד עשר', 'אחד עשרה', 'אחת עשר'], correctIndex: 1, explanation: 'תלמידים (זכר) → אחד עשר תלמידים.', difficulty: 4 },
    { prompt: 'מה פירוש המילה ״פרדוקס״?', options: ['הסכמה מלאה', 'סתירה פנימית מפתיעה', 'הוכחה מתמטית', 'סיכום קצר'], correctIndex: 1, explanation: 'פרדוקס = טענה שנראית סותרת את עצמה.', difficulty: 3 },
  ],
};

/**
 * Progressive Adaptive English Grammar & Tenses Bank (Levels 1..5):
 * Level 1: To Be (am / is / are + negative/questions)
 * Level 2: Have / Has + There is / There are
 * Level 3: Present Simple (do/does, -s/-es) vs Present Progressive (am/is/are + V-ing)
 * Level 4: Past Simple (regular & irregular, didn't + V1) & Future (will / going to)
 * Level 5: Present Perfect (have/has + V3), Conditionals & Passive
 */
const ENGLISH_GRAMMAR_BY_LEVEL: Record<number, StaticBankItem[]> = {
  1: [
    { prompt: 'To Be — השלם: "I ___ ten years old."', options: ['am', 'is', 'are', 'be'], correctIndex: 0, explanation: 'בפועל To Be ("להיות") בהווה, עם הגוף I משתמשים ב-am (I am).', difficulty: 1 },
    { prompt: 'To Be — השלם: "He ___ my best friend."', options: ['am', 'is', 'are', 'has'], correctIndex: 1, explanation: 'בפועל To Be ("להיות") בהווה, עם He / She / It משתמשים ב-is ("הוא החבר הכי טוב שלי"). המילה has פירושה "יש לו" ואינה מתאימה כאן.', difficulty: 1 },
    { prompt: 'To Be — השלם: "We ___ ready for school!"', options: ['am', 'is', 'are', 'was'], correctIndex: 2, explanation: 'בפועל To Be ("להיות") בהווה, עם We / You / They (רבים) משתמשים ב-are (We are).', difficulty: 1 },
    { prompt: 'To Be — השלם: "The dog ___ very cute."', options: ['am', 'are', 'is', 'be'], correctIndex: 2, explanation: 'The dog = It (יחיד), לכן משתמשים ב-is.', difficulty: 1 },
    { prompt: 'To Be (שלילה) — השלם: "They ___ at home right now."', options: ['isn\'t', 'aren\'t', 'am not', 'doesn\'t'], correctIndex: 1, explanation: 'עם They השלילה של are היא aren\'t (are not).', difficulty: 1 },
    { prompt: 'To Be (שאלה) — השלם: "___ she your sister?"', options: ['Am', 'Are', 'Is', 'Do'], correctIndex: 2, explanation: 'בשאלת To Be עם she מתחילים ב-Is (Is she...?).', difficulty: 1 },
  ],
  2: [
    { prompt: 'Have / Has — השלם: "She ___ a new phone."', options: ['have', 'has', 'is', 'are'], correctIndex: 1, explanation: 'עם He / She / It תמיד משתמשים ב-has!', difficulty: 2 },
    { prompt: 'Have / Has — השלם: "They ___ two dogs and a cat."', options: ['has', 'have', 'is', 'was'], correctIndex: 1, explanation: 'עם I / You / We / They משתמשים ב-have!', difficulty: 2 },
    { prompt: 'Have / Has — השלם: "My brother ___ football practice today."', options: ['have', 'has', 'are', 'am'], correctIndex: 1, explanation: 'My brother = He (יחיד), לכן משתמשים ב-has.', difficulty: 2 },
    { prompt: 'Have / Has — השלם: "I ___ a big test tomorrow."', options: ['has', 'have', 'is', 'am'], correctIndex: 1, explanation: 'עם I תמיד משתמשים ב-have (I have).', difficulty: 2 },
    { prompt: 'There is / are — השלם: "There ___ three apples on the table."', options: ['is', 'are', 'has', 'am'], correctIndex: 1, explanation: 'three apples זה רבים, לכן משתמשים ב-There are.', difficulty: 2 },
    { prompt: 'Have / Has (שלילה) — השלם: "He ___ got any homework."', options: ['haven\'t', 'hasn\'t', 'isn\'t', 'aren\'t'], correctIndex: 1, explanation: 'עם He משתמשים ב-has, והשלילה היא hasn\'t.', difficulty: 2 },
  ],
  3: [
    { prompt: 'Present Simple — השלם: "Dan ___ football every Tuesday."', options: ['play', 'plays', 'playing', 'is play'], correctIndex: 1, explanation: 'ב-Present Simple עם He/She/It מוסיפים s לפועל (plays).', difficulty: 3 },
    { prompt: 'Present Simple (שאלה) — השלם: "___ she like pizza?"', options: ['Do', 'Does', 'Is', 'Has'], correctIndex: 1, explanation: 'בשאלה ב-Present Simple עם He/She/It שואלים ב-Does.', difficulty: 3 },
    { prompt: 'Present Progressive — השלם: "Look! It ___ right now."', options: ['rains', 'rain', 'is raining', 'raining'], correctIndex: 2, explanation: 'מילת הרמז right now = הווה ממושך: is + V-ing (is raining).', difficulty: 3 },
    { prompt: 'Present Simple (שלילה) — השלם: "He ___ eat meat."', options: ['don\'t', 'doesn\'t', 'isn\'t', 'hasn\'t'], correctIndex: 1, explanation: 'שלילה ב-Present Simple עם He/She/It: doesn\'t + פועל בסיס (eat).', difficulty: 3 },
    { prompt: 'Present Simple vs Progressive — השלם: "I usually ___ to school by bus."', options: ['am going', 'go', 'goes', 'went'], correctIndex: 1, explanation: 'usually מציין הרגל קבוע (Present Simple) → עם I כותבים go.', difficulty: 3 },
    { prompt: 'Present Progressive — השלם: "We ___ studying for the quiz now."', options: ['is', 'am', 'are', 'do'], correctIndex: 2, explanation: 'ב-Present Progressive עם We משתמשים ב-are + V-ing.', difficulty: 3 },
  ],
  4: [
    { prompt: 'Past Simple — השלם: "Yesterday we ___ a great movie."', options: ['see', 'saw', 'seen', 'seeing'], correctIndex: 1, explanation: 'Yesterday = עבר פשוט (Past Simple). העבר של see הוא saw.', difficulty: 4 },
    { prompt: 'Past Simple (שלילה) — השלם: "She didn\'t ___ to the party."', options: ['went', 'goes', 'go', 'going'], correctIndex: 2, explanation: 'אחרי didn\'t הפועל תמיד חוזר לצורת הבסיס (V1 → go)!', difficulty: 4 },
    { prompt: 'Past Simple (שאלה) — השלם: "___ you finish your homework last night?"', options: ['Do', 'Does', 'Did', 'Were'], correctIndex: 2, explanation: 'בשאלה בעבר (last night) עם פועל רגיל מתחילים ב-Did.', difficulty: 4 },
    { prompt: 'Future (עתיד) — השלם: "Tomorrow I ___ call you."', options: ['will', 'am', 'did', 'has'], correctIndex: 0, explanation: 'לציון עתיד פשוט (Tomorrow) משתמשים ב-will + V1.', difficulty: 4 },
    { prompt: 'Past Simple — השלם: "Last week he ___ a new bike."', options: ['buy', 'buys', 'bought', 'buying'], correctIndex: 2, explanation: 'העבר יוצא הדופן של buy הוא bought.', difficulty: 4 },
    { prompt: 'Future (Going to) — השלם: "They ___ going to visit Eilat next week."', options: ['is', 'am', 'are', 'will'], correctIndex: 2, explanation: 'במבנה be going to עם They משתמשים ב-are going to.', difficulty: 4 },
  ],
  5: [
    { prompt: 'Present Perfect — השלם: "I ___ already finished my project."', options: ['has', 'have', 'am', 'did'], correctIndex: 1, explanation: 'Present Perfect עם I: have + V3 (have finished).', difficulty: 5 },
    { prompt: 'Present Perfect — השלם: "She ___ lived in Tel Aviv for 5 years."', options: ['have', 'has', 'is', 'was'], correctIndex: 1, explanation: 'Present Perfect עם She: has + V3 (has lived).', difficulty: 5 },
    { prompt: 'First Conditional — השלם: "If you study hard, you ___ succeed."', options: ['would', 'will', 'did', 'were'], correctIndex: 1, explanation: 'ב-First Conditional: If + Present Simple → will + V1.', difficulty: 5 },
    { prompt: 'Second Conditional — השלם: "If I ___ rich, I would travel the world."', options: ['am', 'were', 'will be', 'have'], correctIndex: 1, explanation: 'ב-Second Conditional (תנאי דמיוני) משתמשים ב-were אחרי If I.', difficulty: 5 },
    { prompt: 'Passive Voice — השלם: "English ___ spoken all over the world."', options: ['are', 'is', 'has', 'do'], correctIndex: 1, explanation: 'סביל בהווה (יחיד): is + V3 (is spoken).', difficulty: 5 },
  ],
};

/**
 * Progressive Adaptive Hebrew Grammar & Language Bank (Levels 1..5):
 * Level 1: Basic Nouns (שם עצם), Verbs (פועל/פעולה), Adjectives (שם תואר)
 * Level 2: Roots (שורש), Tenses (עבר/הווה/עתיד), Infinitives (שם פועל)
 * Level 3: Action Nouns (שם פעולה) vs Infinitive (שם פועל), Connectors, Number agreement
 * Level 4: Hebrew Verb Patterns — 7 Binyanim (פעל, נפעל, פיעל, הפעיל, התפעל) & Subject/Predicate
 * Level 5: Advanced Binyanim, Action-Noun Binyan mapping, High-School Syntax & Numbers
 */
const HEBREW_GRAMMAR_BY_LEVEL: Record<number, StaticBankItem[]> = {
  1: [
    { prompt: 'איזו מילה היא פועל (פעולה)?', options: ['שולחן', 'רץ', 'כחול', 'ספר'], correctIndex: 1, explanation: '״רץ״ מתאר פעולה שמישהו עושה — לכן זה פועל!', difficulty: 1 },
    { prompt: 'איזו מילה היא שם עצם?', options: ['גדול', 'קופץ', 'כדור', 'מהר'], correctIndex: 2, explanation: '״כדור״ הוא חפץ שאפשר לראות ולגעת בו — זה שם עצם.', difficulty: 1 },
    { prompt: 'איזו מילה היא שם תואר (מתארת איך משהו נראה)?', options: ['יפה', 'כותב', 'מחברת', 'ילד'], correctIndex: 0, explanation: '״יפה״ מתאר תכונה של שם עצם (ילד יפה) — לכן זה שם תואר.', difficulty: 1 },
    { prompt: 'איזו מילה היא פועל (פעולה)?', options: ['כלב', 'אוכל', 'מתוק', 'כיסא'], correctIndex: 1, explanation: '״אוכל״ היא פעולה — לכן זה פועל.', difficulty: 1 },
    { prompt: 'איזו מילה היא שם עצם?', options: ['שמח', 'ישן', 'בית', 'אדום'], correctIndex: 2, explanation: '״בית״ הוא שם עצם (מקום/דבר).', difficulty: 1 },
  ],
  2: [
    { prompt: 'איזו מילה היא שם פועל (מתחיל ב-ל׳)?', options: ['כתיבה', 'לכתוב', 'כותב', 'מכתב'], correctIndex: 1, explanation: 'שם פועל מתחיל באות ל׳ ומתאר פעולה כללית: לכתוב, לשחק, לקרוא.', difficulty: 2 },
    { prompt: 'באיזה זמן הפועל ״יִשְׁמֹר״?', options: ['עבר', 'הווה', 'עתיד', 'ציווי'], correctIndex: 2, explanation: '״ישמור״ מתאר משהו שיקרה בהמשך — זמן עתיד (אות אית״ן י׳).', difficulty: 2 },
    { prompt: 'מהו השורש של המילים ״לשמור, שומר, משמרת״?', options: ['ש-מ-ר', 'מ-ש-ר', 'ל-ש-מ', 'ש-ר-מ'], correctIndex: 0, explanation: 'האותיות המשותפות לכל המשפחה הן ש-מ-ר.', difficulty: 2 },
    { prompt: 'איזו מילה היא שם תואר במשפט ״הכלב החמוד נבח״?', options: ['הכלב', 'החמוד', 'נבח', 'אין'], correctIndex: 1, explanation: '״החמוד״ מתאר את הכלב — לכן זה שם תואר.', difficulty: 2 },
    { prompt: 'באיזה זמן הפועל ״שִׂיחַקְנוּ״?', options: ['עבר', 'הווה', 'עתיד', 'שם פועל'], correctIndex: 0, explanation: '״שיחקנו״ מתאר פעולה שכבר קרתה — זמן עבר.', difficulty: 2 },
  ],
  3: [
    { prompt: 'איזו מילה היא ״שם פעולה״?', options: ['לרוץ', 'ריצה', 'רץ', 'ירוץ'], correctIndex: 1, explanation: '״ריצה״ היא שם הפעולה (השם של הפעולה עצמה), ואילו ״לרוץ״ הוא שם פועל.', difficulty: 3 },
    { prompt: 'מה ההבדל בין ״לכתוב״ לבין ״כתיבה״?', options: ['לכתוב = שם פועל, כתיבה = שם פעולה', 'שתיהן שם עצם רגיל', 'לכתוב = שם תואר', 'כתיבה = זמן עבר'], correctIndex: 0, explanation: '״לכתוב״ (עם ל׳) הוא שם פועל; ״כתיבה״ הוא שם פעולה.', difficulty: 3 },
    { prompt: 'איזו מילת קישור מביעה ניגוד?', options: ['מפני ש', 'אולם', 'לכן', 'כדי ש'], correctIndex: 1, explanation: '״אולם״ (כמו אבל/אך) מביעה קשר של ניגוד.', difficulty: 3 },
    { prompt: 'איזו מילה היא ״שם פעולה״?', options: ['לצייר', 'ציירתי', 'ציור', 'מצייר'], correctIndex: 2, explanation: '״ציור״ הוא שם הפעולה של הפועל לצייר.', difficulty: 3 },
    { prompt: 'במשפט ״הילד קרא ספר מעניין״ — מהו הפועל?', options: ['הילד', 'קרא', 'ספר', 'מעניין'], correctIndex: 1, explanation: '״קרא״ הוא הפועל (הנשוא) במשפט.', difficulty: 2 },
  ],
  4: [
    { prompt: 'באיזה בניין הפועל ״הִתְלַבֵּשׁ״?', options: ['פעל', 'הפעיל', 'התפעל', 'נפעל'], correctIndex: 2, explanation: 'תחילית הִתְ- (הִתְלַבֵּשׁ) מציינת את בניין הִתְפַּעֵל!', difficulty: 4 },
    { prompt: 'באיזה בניין הפועל ״הִסְבִּיר״?', options: ['פיעל', 'הפעיל', 'פעל', 'נפעל'], correctIndex: 1, explanation: 'תבנית הִ__ִי_ (הִסְבִּיר, הִכְתִּיב) היא בניין הִפְעִיל.', difficulty: 4 },
    { prompt: 'באיזה בניין הפועל ״נִשְׁבַּר״?', options: ['פעל', 'נפעל', 'פועל', 'הופעל'], correctIndex: 1, explanation: 'תחילית נִ- בעבר (נִשְׁבַּר, נִכְתַּב) היא בניין נִפְעַל (סביל).', difficulty: 4 },
    { prompt: 'באיזה בניין הפועל ״סִפֵּר״ (סיפר סיפור)?', options: ['פעל', 'פיעל', 'הפעיל', 'התפעל'], correctIndex: 1, explanation: 'תבנית _ִ_ֵּ_ (סִפֵּר, דִּבֵּר, שִׂחֵק) היא בניין פִּעֵל.', difficulty: 4 },
    { prompt: 'מהו ה״נושא״ במשפט ״התלמידים החרוצים סיימו את המשימה״?', options: ['התלמידים', 'החרוצים', 'סיימו', 'המשימה'], correctIndex: 0, explanation: 'מי סיימו? התלמידים — לכן ״התלמידים״ הוא הנושא.', difficulty: 4 },
  ],
  5: [
    { prompt: 'לאיזה בניין שייך שם הפעולה ״הִתְאַמְּנוּת״?', options: ['הפעיל', 'התפעל', 'פיעל', 'נפעל'], correctIndex: 1, explanation: 'שמות פעולה בתבנית הִתְ__ּוּת (התאמנות, התלבשות) שייכים לבניין הִתְפַּעֵל.', difficulty: 5 },
    { prompt: 'לאיזה בניין שייך שם הפעולה ״הַפְעָלָה״?', options: ['פעל', 'פיעל', 'הפעיל', 'הופעל'], correctIndex: 2, explanation: 'תבנית הַ__ָלָה (הפעלה, הזמנה, הסברה) היא שם הפעולה של בניין הִפְעִיל.', difficulty: 5 },
    { prompt: 'באיזה בניין הפועל ״הֻזְמַן״ (הוזמן למסיבה)?', options: ['הפעיל', 'הופעל', 'נפעל', 'פועל'], correctIndex: 1, explanation: 'הֻזְמַן הוא הסביל של הִזְמִין (הפעיל) → בניין הֻפְעַל.', difficulty: 5 },
    { prompt: 'באיזה בניין הפועל ״מְדֻבָּר״?', options: ['פיעל', 'פֻּעַל (פועל)', 'התפעל', 'נפעל'], correctIndex: 1, explanation: 'תבנית מְ_ֻ_ָּ_ (מְדֻבָּר, מְסֻדָּר) היא בניין פֻּעַל (הסביל של פיעל).', difficulty: 5 },
    { prompt: 'איזו מילה היא תואר הפועל במשפט ״היא פתרה את התרגיל במהירות״?', options: ['פתרה', 'התרגיל', 'במהירות', 'היא'], correctIndex: 2, explanation: '״במהירות״ מתארת איך בוצעה הפעולה (פתרה) — זהו תואר הפועל.', difficulty: 5 },
  ],
};

function pickFromBank(
  subject: 'english' | 'hebrew',
  grade: KidsGradeBand,
  usedPrompts: Set<string>,
  skillLevel = 2,
  recentHistory: Set<string> = new Set(),
  focusUnitIds?: string[]
): KidsStudyQuestion {
  const lvl = Math.max(1, Math.min(5, Math.round(skillLevel)));
  const combinedAvoid = new Set<string>([...usedPrompts, ...recentHistory]);

  // If parent pinned specific themed English vocabulary topics (`en_vocab_*`), prioritize them (75%)!
  const hasPinnedEnglishTopics =
    subject === 'english' &&
    Array.isArray(focusUnitIds) &&
    focusUnitIds.some((id) => id.startsWith('en_vocab_'));

  if (subject === 'english' && (hasPinnedEnglishTopics ? Math.random() < 0.75 : Math.random() < 0.42)) {
    const themedQ = generateThemedVocabQuestion(combinedAvoid, hasPinnedEnglishTopics ? focusUnitIds : undefined, lvl);
    if (themedQ && !usedPrompts.has(themedQ.prompt)) {
      usedPrompts.add(themedQ.prompt);
      return themedQ;
    }
  }

  // 78% Massive Dynamic Vocabulary / Procedural Grammar / Roots / Idioms / Opposites / Numbers Engine (1000+ unique questions!)
  if (Math.random() < 0.78) {
    const dynamicQ =
      subject === 'english'
        ? generateDynamicEnglishQuestion(grade, lvl, combinedAvoid)
        : generateDynamicHebrewQuestion(grade, lvl, combinedAvoid);
    if (!usedPrompts.has(dynamicQ.prompt)) {
      usedPrompts.add(dynamicQ.prompt);
      return dynamicQ;
    }
  }

  // 22% Curated Adaptive Grammar & Tenses Bank (matched to skillLevel 1..5)
  let bank: StaticBankItem[];
  if (subject === 'english') {
    const grammarPool = [
      ...(ENGLISH_GRAMMAR_BY_LEVEL[lvl] || []),
      ...(lvl > 1 ? (ENGLISH_GRAMMAR_BY_LEVEL[lvl - 1] || []).slice(0, 2) : []),
      ...ENGLISH_BANK[grade],
    ];
    bank = grammarPool;
  } else {
    const hebGrammarPool = [
      ...(HEBREW_GRAMMAR_BY_LEVEL[lvl] || []),
      ...(lvl > 1 ? (HEBREW_GRAMMAR_BY_LEVEL[lvl - 1] || []).slice(0, 2) : []),
      ...HEBREW_BANK[grade],
    ];
    bank = hebGrammarPool;
  }

  const freshCandidates = bank.filter((q) => !combinedAvoid.has(q.prompt));
  const sessionCandidates = freshCandidates.length > 0 ? freshCandidates : bank.filter((q) => !usedPrompts.has(q.prompt));
  if (sessionCandidates.length === 0) {
    // Exhausted static bank — fall back to dynamic generator!
    const dynamicFallback =
      subject === 'english'
        ? generateDynamicEnglishQuestion(grade, lvl, usedPrompts)
        : generateDynamicHebrewQuestion(grade, lvl, usedPrompts);
    usedPrompts.add(dynamicFallback.prompt);
    return dynamicFallback;
  }

  const item = sessionCandidates[randInt(0, sessionCandidates.length - 1)];
  usedPrompts.add(item.prompt);

  // Shuffle options while preserving correct answer index!
  const indexed = item.options.map((text, idx) => ({ text, isCorrect: idx === item.correctIndex }));
  const mixed = shuffle(indexed);
  return {
    id: `${subject}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    subject,
    prompt: item.prompt,
    options: mixed.map((m) => m.text),
    correctIndex: mixed.findIndex((m) => m.isCorrect),
    ...(item.hint ? { hint: item.hint } : {}),
    explanation: item.explanation,
    difficulty: item.difficulty,
  };
}

const GRAMMAR_STOP_WORDS = new Set([
  'am', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'do', 'does', 'did', 'don\'t', 'doesn\'t', 'didn\'t',
  'have', 'has', 'had', 'haven\'t', 'hasn\'t', 'isn\'t', 'aren\'t',
  'will', 'would', 'would have', 'will have', 'for', 'since', 'during', 'from',
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'by',
]);

/**
 * Single Source of Truth validator: ensures ONLY clean English vocabulary words/phrases
 * (never fill-in-the-blank grammar sentences with `___`, never Hebrew translations) enter mastered/weak word lists!
 */
export function isCleanEnglishVocabWord(word: string): boolean {
  if (!word) return false;
  const trimmed = word.trim();
  if (trimmed.length < 2 || trimmed.length > 28) return false;
  if (trimmed.includes('___') || trimmed.includes('.') || trimmed.includes('?')) return false;
  if (/[\u0590-\u05FF]/.test(trimmed)) return false;
  if (!/^[A-Za-z][A-Za-z\s'-]{1,27}$/.test(trimmed)) return false;
  if (trimmed.split(/\s+/).length > 3) return false;
  return !GRAMMAR_STOP_WORDS.has(trimmed.toLowerCase());
}

/**
 * Single Source of Truth: extracts the target English vocabulary word from a study/arena question
 * for Spaced Repetition (`weakWords` / `masteredWords`). Returns null for grammar fill-in-the-blank items.
 */
export function extractEnglishVocabWord(prompt: string, correctOption?: string): string | null {
  if (!prompt || prompt.includes('___')) return null;
  const quoted = prompt.match(/["״]([^"״]{2,30})["״]/);
  if (quoted && isCleanEnglishVocabWord(quoted[1])) {
    return quoted[1].trim();
  }
  if (correctOption && isCleanEnglishVocabWord(correctOption)) {
    return correctOption.trim();
  }
  return null;
}

function generateCustomVocabQuestion(
  pairs: Array<{ en: string; he: string }>,
  avoidPrompts: Set<string>,
  difficulty: number,
  prefixLabel: string
): KidsStudyQuestion | null {
  const clean = (pairs || []).filter((p) => p?.en?.trim() && p?.he?.trim());
  if (clean.length < 4) return null;
  const shuffled = shuffle(clean);
  for (const target of shuffled) {
    const askEnToHe = Math.random() < 0.55;
    const prompt = askEnToHe
      ? `${prefixLabel} מה הפירוש של המילה "${target.en}"?`
      : `${prefixLabel} איך אומרים "${target.he}" באנגלית?`;
    if (avoidPrompts.has(prompt)) continue;

    const distractors = shuffle(
      clean.filter((c) => c.en.toLowerCase() !== target.en.toLowerCase() && c.he !== target.he)
    ).slice(0, 3);
    if (distractors.length < 3) continue;

    const rawOptions = askEnToHe
      ? [target.he, ...distractors.map((d) => d.he)]
      : [target.en, ...distractors.map((d) => d.en)];
    const indexed = rawOptions.map((text, idx) => ({ text, isCorrect: idx === 0 }));
    const mixed = shuffle(indexed);

    return {
      id: `custom_en_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      subject: 'english',
      prompt,
      options: mixed.map((m) => m.text),
      correctIndex: mixed.findIndex((m) => m.isCorrect),
      explanation: `${target.en} = ${target.he}.`,
      difficulty,
    };
  }
  return null;
}

const GENERAL_KNOWLEDGE_BANK: Record<KidsGradeBand, Array<{ prompt: string; answer: string; wrong: string[]; explanation: string }>> = {
  g1_2: [
    { prompt: 'איזו עיר היא בירת ישראל?', answer: 'ירושלים', wrong: ['תל אביב', 'חיפה', 'אילת'], explanation: 'ירושלים היא עיר הבירה של מדינת ישראל.' },
    { prompt: 'כמה ימים יש בשבוע?', answer: '7', wrong: ['5', '6', '10'], explanation: 'בשבוע יש 7 ימים: מראשון עד שבת.' },
    { prompt: 'איזה כוכב מאיר לנו ביום?', answer: 'השמש', wrong: ['הירח', 'מאדים', 'שבתאי'], explanation: 'השמש היא הכוכב שמאיר ומחמם את כדור הארץ.' },
    { prompt: 'איזו חיה היא הגדולה ביותר בים?', answer: 'לווייתן כחול', wrong: ['כריש', 'דולפין', 'צב ים'], explanation: 'הלווייתן הכחול הוא בעל החיים הגדול ביותר על פני כדור הארץ.' },
    { prompt: 'באיזו עונה יורד גשם בישראל?', answer: 'חורף', wrong: ['קיץ', 'אביב', 'סתיו'], explanation: 'בישראל רוב הגשמים יורדים בעונת החורף.' },
  ],
  g3_4: [
    { prompt: 'מהו הימה הגדול ביותר שנמצא בצפון ישראל?', answer: 'הכנרת', wrong: ['ים המלח', 'ים סוף', 'הים התיכון'], explanation: 'הכנרת היא ימת המים המתוקים הגדולה בישראל.' },
    { prompt: 'כמה יבשות יש בעולם?', answer: '7', wrong: ['5', '6', '8'], explanation: 'בעולם יש 7 יבשות: אסיה, אפריקה, אירופה, אמריקה הצפונית, הדרומית, אוסטרליה ואנטארקטיקה.' },
    { prompt: 'מהו כוכב הלכת האדום?', answer: 'מאדים', wrong: ['נוגה', 'צדק', 'שבתאי'], explanation: 'מאדים נקרא כוכב הלכת האדום בגלל תחמוצת הברזל שעל פניו.' },
    { prompt: 'איזה גז צמחים משחררים לאוויר בתהליך הפוטוסינתזה?', answer: 'חמצן', wrong: ['חנקן', 'הליום', 'פחמן דו-חמצני'], explanation: 'הצמחים קולטים פחמן דו-חמצני ומשחררים חמצן שאנו נושמים.' },
    { prompt: 'מי היה ראש הממשלה הראשון של ישראל?', answer: 'דוד בן-גוריון', wrong: ['בנימין זאב הרצל', 'יצחק רבין', 'גולדה מאיר'], explanation: 'דוד בן-גוריון הכריז על הקמת המדינה והיה ראש הממשלה הראשון.' },
  ],
  g5_6: [
    { prompt: 'מהו ההר הגבוה ביותר בישראל?', answer: 'החרמון', wrong: ['הר מירון', 'הר תבור', 'הר הכרמל'], explanation: 'החרמון הוא ההר הגבוה ביותר בישראל (מעל 2,200 מטר).' },
    { prompt: 'איזה איבר בגוף האדם שואב ומזרים את הדם?', answer: 'הלב', wrong: ['הריאות', 'הכבד', 'הקיבה'], explanation: 'הלב פועל כמשאבה שמזרימה דם עשיר בחמצן לכל הגוף.' },
    { prompt: 'מהו הנהר הארוך ביותר באפריקה?', answer: 'הנילוס', wrong: ['האמזונס', 'הירדן', 'הדנובה'], explanation: 'נהר הנילוס זורם צפונה דרך מצרים אל הים התיכון.' },
    { prompt: 'באיזו שנה הוקמה מדינת ישראל?', answer: '1948', wrong: ['1945', '1956', '1967'], explanation: 'מדינת ישראל הוכרזה ב־14 במאי 1948 (ה׳ באייר תש״ח).' },
    { prompt: 'מהו כוכב הלכת הגדול ביותר במערכת השמש?', answer: 'צדק', wrong: ['שבתאי', 'כדור הארץ', 'נפטון'], explanation: 'צדק הוא ענק גזים וכוכב הלכת הגדול ביותר במערכת השמש.' },
  ],
  g7_9: [
    { prompt: 'מהו היסוד הכימי שסימנו H2O מייצג תרכובת שלו עם חמצן?', answer: 'מימן', wrong: ['הליום', 'חנקן', 'פחמן'], explanation: 'מים (H2O) מורכבים משני אטומי מימן (H) ואטום חמצן (O).' },
    { prompt: 'מהו המקום הנמוך ביותר על פני היבשה בכדור הארץ?', answer: 'ים המלח', wrong: ['עמק המוות', 'הכנרת', 'הסהרה'], explanation: 'ים המלח נמצא ביותר מ־430 מטר מתחת לפני הים.' },
    { prompt: 'איזה מדען ניסח את חוקי התנועה והכבידה?', answer: 'אייזק ניוטון', wrong: ['אלברט איינשטיין', 'גלילאו גליליי', 'ניקולה טסלה'], explanation: 'אייזק ניוטון ניסח את שלושת חוקי התנועה ואת חוק הכבידה העולמי.' },
    { prompt: 'מהו היחידה למדידת זרם חשמלי?', answer: 'אמפר', wrong: ['וולט', 'אוהם', 'וואט'], explanation: 'זרם חשמלי נמדד באמפר (A), מתח בוולט (V) והתנגדות באוהם (Ω).' },
    { prompt: 'איזו יבשת היא הקרה והיבשה ביותר בכדור הארץ?', answer: 'אנטארקטיקה', wrong: ['אסיה', 'אוסטרליה', 'אירופה'], explanation: 'אנטארקטיקה מכוסה קרח ונחשבת למדבר הקר הגדול בעולם.' },
  ],
  g10_12: [
    { prompt: 'מהו המבנה התאי שאחראי על הפקת אנרגיה (ATP) בתא?', answer: 'מיטוכונדריה', wrong: ['ריבוזום', 'גרעין התא', 'ליזוזום'], explanation: 'המיטוכונדריה מכונה "תחנת הכוח של התא" ומפיקה אנרגיית ATP.' },
    { prompt: 'מהי מהירות האור בריק (בקירוב)?', answer: '300,000 ק״מ לשנייה', wrong: ['30,000 ק״מ לשנייה', '3,000 ק״מ לשנייה', '1,000,000 ק״מ לשנייה'], explanation: 'מהירות האור בריק היא כ־299,792 ק״מ לשנייה.' },
    { prompt: 'מי פיתח את תורת היחסות הכללית?', answer: 'אלברט איינשטיין', wrong: ['נילס בוהר', 'ריצ׳רד פיינמן', 'סטיבן הוקינג'], explanation: 'אלברט איינשטיין פרסם את תורת היחסות הכללית בשנת 1915.' },
    { prompt: 'איזה יסוד נמצא בבסיס כל התרכובות האורגניות?', answer: 'פחמן', wrong: ['צורן', 'חנקן', 'נתרן'], explanation: 'פחמן יוצר 4 קשרים קוולנטיים ומהווה את השלד של הכימיה האורגנית.' },
  ],
};

function generateGeneralKnowledgeQuestion(
  grade: KidsGradeBand,
  usedPrompts: Set<string>,
  skillLevel = 2
): KidsStudyQuestion {
  const pool = GENERAL_KNOWLEDGE_BANK[grade] || GENERAL_KNOWLEDGE_BANK.g5_6;
  const fresh = pool.filter((item) => !usedPrompts.has(item.prompt));
  const pick = (fresh.length > 0 ? fresh : pool)[randInt(0, (fresh.length > 0 ? fresh : pool).length - 1)];
  const opts = shuffle([pick.answer, ...pick.wrong.slice(0, 3)]);
  return {
    id: `gen_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    subject: 'general',
    prompt: `🌍 ${pick.prompt}`,
    options: opts,
    correctIndex: opts.indexOf(pick.answer),
    explanation: pick.explanation,
    difficulty: skillLevel,
  };
}

function generateCustomStudyItemQuestion(
  items: KidsCustomStudyItem[],
  grade: KidsGradeBand,
  usedPrompts: Set<string>,
  skillLevel = 2
): KidsStudyQuestion | null {
  const eligible = items.filter(
    (it) => (it.gradeScope === 'all' || it.gradeScope === grade) && !usedPrompts.has(it.question)
  );
  if (eligible.length === 0) return null;
  const pick = eligible[randInt(0, eligible.length - 1)];
  const fallbackWrong = items
    .filter((x) => x.id !== pick.id && x.answer !== pick.answer)
    .map((x) => x.answer);
  const wrongPool = [
    ...(Array.isArray(pick.wrongOptions) ? pick.wrongOptions.filter(Boolean) : []),
    ...fallbackWrong,
    'אף תשובה אינה נכונה',
    'תשובה אחרת',
    'לא צוין בחומר',
  ].filter((v, idx, arr) => v !== pick.answer && arr.indexOf(v) === idx);
  const opts = shuffle([pick.answer, ...wrongPool.slice(0, 3)]);
  const mappedSubj: 'math' | 'english' | 'hebrew' | 'general' =
    pick.subjectKey === 'math' || pick.subjectKey === 'english' || pick.subjectKey === 'hebrew'
      ? pick.subjectKey
      : 'general';
  return {
    id: `cust_${pick.id}_${Date.now()}`,
    subject: mappedSubj,
    prompt: `📚 ${pick.subjectLabel}: ${pick.question}`,
    options: opts,
    correctIndex: opts.indexOf(pick.answer),
    explanation: `התשובה הנכונה (${pick.subjectLabel}): ${pick.answer}`,
    difficulty: skillLevel,
  };
}

/**
 * Generates a fresh adaptive question batch of any size with persistent 120-question anti-repeat memory
 * plus Duolingo-style Spaced Repetition for previously missed English words (`weakWords`),
 * Parent Exam Custom Vocab (`customVocab`), Grade-Matched Community Vocab (`communityVocab`),
 * and Parent/Teacher Custom Study Material (`customStudyItems`).
 */
export function generateAdaptiveQuestionBatch(
  grade: KidsGradeBand = 'g5_6',
  subject: KidsStudySubject = 'mix',
  skillLevel = 2,
  count = 5,
  focusUnitIds?: string[],
  weakWords?: string[],
  customVocab?: KidsCustomVocabItem[],
  communityVocab?: Array<{ en: string; he: string }>,
  masteredWords?: string[],
  customStudyItems?: KidsCustomStudyItem[]
): KidsStudyQuestion[] {
  const questions: KidsStudyQuestion[] = [];
  const usedPrompts = new Set<string>();
  const recentHistory = new Set<string>(loadRecentPromptHistory());
  // Exam-date-aware priority selection (nearest upcoming exam first, auto-spillover at >= 80% mastery!)
  const examPool = selectActiveExamVocabPool(customVocab, masteredWords, weakWords);
  const hasActiveExamVocab = examPool.words.length >= 4;
  // 'mix' = true balanced Mix across ALL 4 subjects (Math, English, Hebrew, General Knowledge)!
  // 'mix_exams' = Exam-Focused Smart Mix driven by upcoming Calendar exams!
  const mixCycle: Array<'math' | 'english' | 'hebrew' | 'general'> =
    subject === 'mix_exams'
      ? examPool.recommendedMixCycle
      : ['math', 'english', 'hebrew', 'general'];
  const maxWeakInject = Array.isArray(weakWords) && weakWords.length > 0
    ? Math.min(weakWords.length, count >= 8 ? 3 : 2)
    : 0;
  let weakInjected = 0;

  const examWeight = hasActiveExamVocab ? (subject === 'mix_exams' ? 0.96 : 0.65) : 0;
  const matchingCustomItems = Array.isArray(customStudyItems)
    ? customStudyItems.filter((it) => {
        if (it.gradeScope !== 'all' && it.gradeScope !== grade) return false;
        if (subject === 'mix' || subject === 'mix_exams') return true;
        if (subject === 'general') return it.subjectKey === 'general' || !['math', 'english', 'hebrew'].includes(it.subjectKey);
        return it.subjectKey === subject;
      })
    : [];

  for (let i = 0; i < count; i++) {
    // Inject Parent/Teacher custom subject study material smoothly into the game!
    if (matchingCustomItems.length > 0 && (i === 0 || Math.random() < 0.35)) {
      const custQ = generateCustomStudyItemQuestion(matchingCustomItems, grade, usedPrompts, skillLevel);
      if (custQ) {
        usedPrompts.add(custQ.prompt);
        questions.push(custQ);
        continue;
      }
    }

    const chosen: 'math' | 'english' | 'hebrew' | 'general' =
      subject === 'mix' || subject === 'mix_exams'
        ? mixCycle[i % mixCycle.length]
        : subject;

    if (chosen === 'general') {
      const gq = generateGeneralKnowledgeQuestion(grade, usedPrompts, skillLevel);
      usedPrompts.add(gq.prompt);
      questions.push(gq);
    } else if (chosen === 'math') {
      let q = generateMathQuestion(grade, skillLevel);
      let guard = 0;
      while ((usedPrompts.has(q.prompt) || recentHistory.has(q.prompt)) && guard < 12) {
        q = generateMathQuestion(grade, skillLevel);
        guard++;
      }
      usedPrompts.add(q.prompt);
      questions.push(q);
    } else if (chosen === 'english' && hasActiveExamVocab && Math.random() < examWeight) {
      const examQ = generateCustomVocabQuestion(examPool.words, new Set([...usedPrompts, ...recentHistory]), skillLevel, examPool.label || '🎯 מבחן:')
        || generateCustomVocabQuestion(examPool.words, usedPrompts, skillLevel, examPool.label || '🎯 מבחן:');
      if (examQ) {
        usedPrompts.add(examQ.prompt);
        questions.push(examQ);
        continue;
      }
      questions.push(pickFromBank(chosen, grade, usedPrompts, skillLevel, recentHistory, focusUnitIds));
    } else if (chosen === 'english' && weakInjected < maxWeakInject && weakWords) {
      const shuffledWeak = shuffle(weakWords);
      const reviewQ =
        generateWeakWordReinforcementQuestion(shuffledWeak, new Set([...usedPrompts, ...recentHistory]), skillLevel) ||
        generateWeakWordReinforcementQuestion(shuffledWeak, usedPrompts, skillLevel);
      if (reviewQ) {
        usedPrompts.add(reviewQ.prompt);
        questions.push(reviewQ);
        weakInjected++;
        continue;
      }
      questions.push(pickFromBank(chosen, grade, usedPrompts, skillLevel, recentHistory, focusUnitIds));
    } else if (chosen === 'english' && Array.isArray(communityVocab) && communityVocab.length >= 4 && Math.random() < 0.25) {
      const commQ = generateCustomVocabQuestion(communityVocab, new Set([...usedPrompts, ...recentHistory]), skillLevel, '');
      if (commQ) {
        usedPrompts.add(commQ.prompt);
        questions.push(commQ);
        continue;
      }
      questions.push(pickFromBank(chosen, grade, usedPrompts, skillLevel, recentHistory, focusUnitIds));
    } else {
      questions.push(pickFromBank(chosen, grade, usedPrompts, skillLevel, recentHistory, focusUnitIds));
    }
  }
  const enriched = questions.map((q) => ({
    ...q,
    hint: q.hint || buildSmartRuleHint(q.prompt, q.options[q.correctIndex] || '', q.subject === 'general' ? 'hebrew' : q.subject),
  }));
  recordRecentPrompts(enriched.map((q) => q.prompt));
  return enriched;
}

/**
 * Generates a fresh adaptive Daily Study Session (3 or 5 questions, zero duplicates).
 */
export function generateDailyStudySession(
  grade: KidsGradeBand = 'g5_6',
  subject: KidsStudySubject = 'mix',
  skillLevel = 2,
  count: 3 | 5 = 3,
  focusUnitIds?: string[],
  weakWords?: string[],
  customVocab?: KidsCustomVocabItem[],
  communityVocab?: Array<{ en: string; he: string }>,
  masteredWords?: string[],
  customStudyItems?: KidsCustomStudyItem[]
): KidsStudyQuestion[] {
  return generateAdaptiveQuestionBatch(
    grade,
    subject,
    skillLevel,
    count,
    focusUnitIds,
    weakWords,
    customVocab,
    communityVocab,
    masteredWords,
    customStudyItems
  );
}

/** Returns a stable weekly key like `2026-W51` (Sunday-based week in Israel) */
export function getStudyWeekKey(d: Date = new Date()): string {
  const startOfYear = new Date(d.getFullYear(), 0, 1);
  const diffDays = Math.floor((d.getTime() - startOfYear.getTime()) / 86400000);
  const weekNum = Math.floor((diffDays + startOfYear.getDay()) / 7) + 1;
  return `${d.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
}

/**
 * Generates a 5-question Weekly Review Exam (Spaced Repetition):
 * Prioritizes words/prompts the child encountered during the week, then fills with fresh grade-matched items!
 */
export function generateWeeklyBossSession(
  grade: KidsGradeBand = 'g5_6',
  subject: KidsStudySubject = 'mix',
  skillLevel = 2,
  recentPrompts: string[] = [],
  customVocab?: KidsCustomVocabItem[],
  weakWords?: string[],
  masteredWords?: string[]
): KidsStudyQuestion[] {
  const questions: KidsStudyQuestion[] = [];
  const usedPrompts = new Set<string>();
  const recentSet = new Set(recentPrompts);
  const isAnyMix = subject === 'mix' || subject === 'mix_exams';

  // 0. If parent has upcoming exam words, inject 2 exam vocab questions right into the Weekly Boss!
  const examPool = selectActiveExamVocabPool(customVocab, masteredWords, weakWords);
  if ((subject === 'english' || isAnyMix) && examPool.words.length >= 4) {
    for (let i = 0; i < 2; i++) {
      const eq = generateCustomVocabQuestion(examPool.words, usedPrompts, skillLevel, examPool.label || '🎯 מבחן:');
      if (eq) {
        usedPrompts.add(eq.prompt);
        questions.push(eq);
      }
    }
  }

  const bankEntries: Array<{ item: StaticBankItem; subj: 'english' | 'hebrew' }> = [];
  if (subject === 'english' || isAnyMix) {
    ENGLISH_BANK[grade].forEach((item) => bankEntries.push({ item, subj: 'english' }));
  }
  if (subject === 'hebrew' || isAnyMix) {
    HEBREW_BANK[grade].forEach((item) => bankEntries.push({ item, subj: 'hebrew' }));
  }

  // 1. Prioritize recently practiced words/prompts (Spaced Repetition!)
  const prioritized = shuffle(bankEntries.filter((e) => recentSet.has(e.item.prompt)));
  for (const entry of prioritized) {
    if (questions.length >= 3) break;
    usedPrompts.add(entry.item.prompt);
    const indexed = entry.item.options.map((text, idx) => ({ text, isCorrect: idx === entry.item.correctIndex }));
    const mixed = shuffle(indexed);
    questions.push({
      id: `boss_${entry.subj}_${Date.now()}_${questions.length}`,
      subject: entry.subj,
      prompt: entry.item.prompt,
      options: mixed.map((m) => m.text),
      correctIndex: mixed.findIndex((m) => m.isCorrect),
      explanation: entry.item.explanation,
      difficulty: entry.item.difficulty,
    });
  }

  // 2. Fill remaining up to 5 questions (including parent exam vocab!)
  const extra = generateDailyStudySession(
    grade,
    subject,
    Math.min(5, skillLevel + 1),
    5,
    undefined,
    weakWords,
    customVocab,
    undefined,
    masteredWords
  );
  for (const q of extra) {
    if (questions.length >= 5) break;
    if (usedPrompts.has(q.prompt)) continue;
    usedPrompts.add(q.prompt);
    questions.push(q);
  }
  return questions.slice(0, 5);
}
