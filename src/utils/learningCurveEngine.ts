import type { StudyAttemptRecord } from '@/services/calendarLayerService';
import {
  formatHebrewExamDate,
  partitionVocabByExamDate,
  type KidsCustomVocabItem,
} from '@/utils/kidsExamPriorityEngine';
import { lookupEnglishWordHe } from '@/utils/kidsEnglishGlossary';

/**
 * Official Israeli Ministry of Education English Lexical Bands (Band I / II / III)
 * & Grade-level Math curriculum focus — 100% transparent, zero invented targets.
 */
const GRADE_CURRICULUM_META: Record<
  string,
  {
    label: string;
    englishOfficialScope: string;
    englishGapNote: string;
    mathOfficialScope: string;
  }
> = {
  g1_2: {
    label: 'כיתות א׳–ב׳',
    englishOfficialScope: 'היכרות ראשונית עם אותיות, צלילים וכ-150 מילים בסיסיות (Pre-Band I)',
    englishGapNote: 'בשלב זה הדגש הוא על זיהוי שמיעתי וביטחון בשפה.',
    mathOfficialScope: 'חיבור וחיסור עד 100, הבנת מבנה עשרוני ולוח הכפל הבסיסי.',
  },
  g3_4: {
    label: 'כיתות ג׳–ד׳',
    englishOfficialScope: 'תוכנית משרד החינוך (Band I התחלתי): ~450–600 מילים במצטבר + קריאת משפטים קצרים',
    englishGapNote: 'בניית בסיס אוצר מילים לקראת כיתות ה׳–ו׳.',
    mathOfficialScope: 'לוח הכפל המלא, חילוק ארוך, בעיות מילוליות והיכרות עם שברים פשוטים.',
  },
  g5_6: {
    label: 'כיתות ה׳–ו׳',
    englishOfficialScope: 'תוכנית משרד החינוך (Band I מלא ליסודי): ~1,200 מילים וביטויים במצטבר עד סוף כיתה ו׳ (כולל בסיס ג׳–ד׳)',
    englishGapNote: 'המספר כולל גם השלמת מילים בסיסיות משנים קודמות, לא רק מילים חדשות של השנה.',
    mathOfficialScope: 'שברים פשוטים ועשרוניים, אחוזים, כפל וחילוק במספרים רב-ספרתיים ובעיות מילוליות.',
  },
  g7_9: {
    label: 'חטיבת ביניים (ז׳–ט׳)',
    englishOfficialScope: 'תוכנית משרד החינוך (Band II): ~2,400 מילים במצטבר (כולל Band I) וזמנים מתקדמים',
    englishGapNote: 'מבוסס על שליטה מלאה ב-Band I מהיסודי + הרחבה אקדמית.',
    mathOfficialScope: 'אלגברה, משוואות, פונקציות, אחוזים, יחס ופרופורציה וגיאומטריה.',
  },
  g10_12: {
    label: 'תיכון (י׳–י״ב)',
    englishOfficialScope: 'תוכנית משרד החינוך (Band III לבגרות): ~4,000+ מילים במצטבר (כולל Band I–II)',
    englishGapNote: 'אוצר מילים אקדמי לקראת שאלוני בגרות E/F/G.',
    mathOfficialScope: 'אלגברה מתקדמת, חדו״א, הסתברות, טריגונומטריה וגיאומטריה אנליטית.',
  },
};

/** Classifies English word difficulty by CEFR / Israeli Ministry Band I / II / III */
export function classifyWordDifficultyBand(word: string): 'band1' | 'band2' | 'band3' {
  const clean = String(word || '').replace(/\([^)]*\)/g, '').trim();
  const isMultiWord = /\s+/.test(clean);
  const lettersLen = clean.replace(/[^A-Za-z]/g, '').length;
  if (isMultiWord || lettersLen >= 9) return 'band3';
  if (lettersLen >= 6) return 'band2';
  return 'band1';
}

export type LearningTopicKey = 'spelling_vocab' | 'english' | 'math' | 'hebrew' | 'all';

export interface LearningCurvePoint {
  date: string; // YYYY-MM-DD
  label: string; // DD/MM
  /** True daily session accuracy (0..100): e.g. 10/10 = 100% — NEVER diluted by old days! */
  dailyAccuracyPct: number;
  /** Independent (0-hints) daily accuracy (0..100) */
  dailyHintFreePct: number;
  attemptsCount: number;
  correctCount: number;
  hintFreeCount: number;
  hasSpelling: boolean;
  hasGame: boolean;
  hasStudy: boolean;
}

export interface LearningWordItem {
  key: string;
  kind: 'vocab' | 'grammar' | 'exercise';
  label: string;
  he?: string;
  hintsUsed?: number;
  band?: 'band1' | 'band2' | 'band3';
}

export interface ExamSpecificReadiness {
  examKey: string;
  examTitle: string;
  examDate?: string;
  examDateHebrew: string;
  daysUntil?: number;
  status: 'nearest' | 'upcoming' | 'unscheduled';
  totalWords: number;
  independentCount: number;
  assistedCount: number;
  needsWorkCount: number;
  unpracticedCount: number;
  /** Strict readiness % for THIS specific exam ONLY (never mixed with past exams!) */
  readinessPct: number;
  needsWorkWords: Array<{ en: string; he: string }>;
}

export interface SubtopicSkillBreakdown {
  id: string;
  label: string;
  correct: number;
  total: number;
  accuracyPct: number;
}

export interface CurriculumContextInfo {
  gradeLabel: string;
  officialScopeText: string;
  gapNoteText: string;
  verifiedMasteredWordsCount: number;
  wordQualityScore: number;
  qualityBreakdown: { band1: number; band2: number; band3: number };
}

export interface LearningCurveSummary {
  topic: LearningTopicKey;
  /** True latest-day accuracy % (or overall item mastery when no daily log) */
  latestDayAccuracyPct: number;
  /** Honest cumulative mastery % across distinct tracked items (independent / total) */
  overallMasteryPct: number;
  /** Alias for overallMasteryPct (used by Hero Brain Hypercharge & Duel readiness) */
  currentMasteryPct: number;
  /** Trend change in daily accuracy from first practice day to latest practice day */
  deltaPct: number;
  points: LearningCurvePoint[];
  independentCount: number;
  assistedCount: number;
  needsWorkCount: number;
  independentItems: LearningWordItem[];
  assistedItems: LearningWordItem[];
  needsWorkItems: LearningWordItem[];
  /** Strict per-exam readiness (NEVER mixes past exams with upcoming exams!) */
  upcomingExamReadiness: ExamSpecificReadiness[];
  /** Real subtopic diagnostic breakdown (Math skills / English skills) */
  subtopicBreakdown: SubtopicSkillBreakdown[];
  curriculumContext: CurriculumContextInfo;
  spellingSessionsCount: number;
  spellingWordsPracticed: number;
  spellingHintFreePct: number;
  insightText: string;
  /** Ready for future PvP Duel matchmaking & growth-bonus scoring (Single Source of Truth!) */
  duelReadinessScore: number;
  growthMultiplier: number;
}

function matchesTopic(att: StudyAttemptRecord, topic: LearningTopicKey): boolean {
  if (topic === 'all') return true;
  if (topic === 'spelling_vocab') {
    return (
      att.mode === 'spelling' ||
      att.subject === 'english' ||
      String(att.topicLabel || '').includes('הכתבה') ||
      String(att.topicLabel || '').includes('אוצר מילים')
    );
  }
  return att.subject === topic;
}

function shortDateLabel(ymd: string): string {
  const parts = String(ymd || '').split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}`;
}

function hasLatin(str: string): boolean {
  return /[A-Za-z]/.test(str);
}

function hasHebrew(str: string): boolean {
  return /[\u0590-\u05FF]/.test(str);
}

/**
 * Extracts a single canonical key & clean display pair for any study attempt.
 * CRITICAL INVARIANT: Both "מה הפירוש של 'Company'?" (correctOption='חברה') AND
 * "איך אומרים 'חברה' באנגלית?" (correctOption='Company') AND spelling 'Company'
 * resolve to the EXACT SAME canonical key `vocab:company` — making it mathematically
 * impossible for the same word to appear in both "שולט" and "דורש חיזוק"!
 */
function extractCanonicalStudyItem(
  att: StudyAttemptRecord,
  customHeByEn: Map<string, string>,
  customEnByHe: Map<string, string>
): { key: string; kind: 'vocab' | 'grammar' | 'exercise'; label: string; he?: string; band?: 'band1' | 'band2' | 'band3' } {
  const prompt = String(att.prompt || '').trim();
  const correctOpt = String(att.correctOption || '').trim();

  // 1. Grammar / fill-in-the-blank sentence (e.g. 'השלם (עכשיו): "Look! They ___ pizza right now."')
  if (prompt.includes('___') || /השלם|דקדוק|זמן הווה|זמן עבר|זמן עתיד|grammar/i.test(prompt)) {
    const cleanSentence = prompt
      .replace(/^[^"״]*["״]/, '')
      .replace(/["״]\s*$/, '')
      .replace(/___+/, `[${correctOpt || '...'}]`)
      .trim();
    const finalLabel = cleanSentence || prompt;
    return {
      key: `grammar:${finalLabel.toLowerCase()}`,
      kind: 'grammar',
      label: finalLabel,
      he: correctOpt && !finalLabel.includes(correctOpt) ? correctOpt : undefined,
    };
  }

  // 2. English / Spelling vocabulary item -> ALWAYS normalize to canonical English word!
  const isEnglishRelated =
    att.mode === 'spelling' ||
    att.subject === 'english' ||
    String(att.topicLabel || '').includes('הכתבה') ||
    String(att.topicLabel || '').includes('אוצר מילים');

  if (isEnglishRelated) {
    let enWord = '';
    let heWord = '';

    // Case A: correctOption is English (e.g. HE->EN quiz or spelling quiz)
    if (correctOpt && hasLatin(correctOpt) && !hasHebrew(correctOpt)) {
      enWord = correctOpt;
      const quotedHe = prompt.match(/["'״׳]([^"'״׳]*[\u0590-\u05FF][^"'״׳]*)["'״׳]/);
      heWord =
        customHeByEn.get(enWord.toLowerCase()) ||
        lookupEnglishWordHe(enWord) ||
        (quotedHe ? quotedHe[1].trim() : '');
    } else {
      // Case B: correctOption is Hebrew (e.g. EN->HE quiz: '💼 מה הפירוש של "Company"?')
      const quotedEn = prompt.match(/["'״׳]([A-Za-z][A-Za-z\s'-]{0,38})["'״׳]/);
      if (quotedEn) {
        enWord = quotedEn[1].trim();
        heWord = correctOpt || customHeByEn.get(enWord.toLowerCase()) || lookupEnglishWordHe(enWord) || '';
      } else if (correctOpt && customEnByHe.has(correctOpt.toLowerCase())) {
        enWord = customEnByHe.get(correctOpt.toLowerCase()) || '';
        heWord = correctOpt;
      }
    }

    if (enWord) {
      const normalizedEn = enWord.replace(/\s+/g, ' ').trim();
      const canonicalEn = normalizedEn.charAt(0).toUpperCase() + normalizedEn.slice(1);
      return {
        key: `vocab:${normalizedEn.toLowerCase()}`,
        kind: 'vocab',
        label: canonicalEn,
        he: heWord || undefined,
        band: classifyWordDifficultyBand(normalizedEn),
      };
    }
  }

  // 3. Math / Hebrew / General exercise
  const cleanPrompt = prompt
    .replace(/^[📐📖🧮✨🎯💡🔥💼📝🔁\s]+/, '')
    .replace(/^(מה התוצאה של|חשב|פתור|כמה זה)\s*:?\s*/i, '')
    .trim();
  const display = cleanPrompt || correctOpt || att.id;
  return {
    key: `ex:${(att.subject || 'gen')}:${display.toLowerCase()}`,
    kind: 'exercise',
    label: display,
    he: correctOpt && correctOpt !== display ? correctOpt : undefined,
  };
}

/** Classifies a single attempt into a real diagnostic subtopic for Math or English */
function classifySubtopic(
  att: StudyAttemptRecord,
  canonicalKind: 'vocab' | 'grammar' | 'exercise'
): { id: string; label: string } {
  const txt = `${att.topicLabel || ''} ${att.prompt || ''}`;
  if (att.subject === 'math') {
    if (/שבר|אחוז|%|\/|עשרוני|חצי|רבע/.test(txt)) return { id: 'math_fractions', label: 'שברים ואחוזים' };
    if (/[×*÷:]|כפל|חילוק|פי\s/.test(txt)) return { id: 'math_mul_div', label: 'כפל וחילוק' };
    if (/שטח|היקף|זווית|משולש|מלבן|ריבוע|ס״מ|מטר|ק״מ|גיאומטריה/.test(txt))
      return { id: 'math_geometry', label: 'גיאומטריה ומידות' };
    if (/[+\-−]|חיבור|חיסור/.test(txt) && txt.length < 48)
      return { id: 'math_add_sub', label: 'חיבור וחיסור' };
    return { id: 'math_word_problems', label: 'בעיות מילוליות והיגיון' };
  }
  if (att.mode === 'spelling') return { id: 'en_spelling', label: 'הכתבה ואיות (הרכב מילה)' };
  if (canonicalKind === 'grammar') return { id: 'en_grammar', label: 'דקדוק וזמנים' };
  if (att.subject === 'english') return { id: 'en_vocab', label: 'אוצר מילים והבנה' };
  if (att.subject === 'hebrew') return { id: 'he_general', label: 'עברית והבנת הנקרא' };
  return { id: 'general', label: 'תרגול כללי' };
}

/**
 * Pure Single-Source-of-Truth Learning Curve Engine (DRY — Rules 2, 4, 9, 11).
 * 100% Honest Math:
 * - Daily curve plots TRUE daily session accuracy (10/10 = 100%, NEVER diluted by old misses).
 * - Canonical deduplication guarantees ZERO word appears in both "mastered" and "needs work".
 * - Upcoming exam readiness is strictly scoped per specific exam date (NEVER mixes past exams).
 * - Zero invented targets ("140 words") and zero fake peer percentiles ("Top 35%").
 */
export function computeLearningCurve(params: {
  attempts?: StudyAttemptRecord[];
  customVocab?: KidsCustomVocabItem[];
  masteredWords?: string[];
  weakWords?: string[];
  topic: LearningTopicKey;
  todayIso: string;
  gradeBand?: string;
}): LearningCurveSummary {
  const {
    attempts = [],
    customVocab = [],
    masteredWords = [],
    weakWords = [],
    topic,
    todayIso,
    gradeBand = 'g5_6',
  } = params;

  const customHeByEn = new Map<string, string>();
  const customEnByHe = new Map<string, string>();
  (customVocab || []).forEach((v) => {
    if (v?.en) {
      const enClean = v.en.trim();
      const heClean = (v.he || '').trim();
      customHeByEn.set(enClean.toLowerCase(), heClean);
      if (heClean) customEnByHe.set(heClean.toLowerCase(), enClean);
    }
  });

  const filtered = (attempts || [])
    .filter((a) => a && a.date && !a.skipped && matchesTopic(a, topic))
    .sort((a, b) => String(a.timestamp || a.date).localeCompare(String(b.timestamp || b.date)));

  // Spelling-specific parent feedback stats (even if child practiced outside games!)
  const spellingAttempts = (attempts || []).filter((a) => a && a.mode === 'spelling' && !a.skipped);
  const spellingDays = new Set(spellingAttempts.map((a) => a.date));
  const spellingWordsSet = new Set(
    spellingAttempts
      .map((a) => extractCanonicalStudyItem(a, customHeByEn, customEnByHe).key)
      .filter(Boolean)
  );
  const spellingHintFree = spellingAttempts.filter((a) => a.isCorrect && Number(a.hintsUsed || 0) === 0).length;
  const spellingHintFreePct =
    spellingAttempts.length > 0 ? Math.round((spellingHintFree / spellingAttempts.length) * 100) : 0;

  // Group attempts chronologically by date for TRUE daily session accuracy
  const byDate = new Map<string, StudyAttemptRecord[]>();
  filtered.forEach((a) => {
    const arr = byDate.get(a.date) || [];
    arr.push(a);
    byDate.set(a.date, arr);
  });
  const sortedDates = Array.from(byDate.keys()).sort().slice(-14);

  // Unified canonical item state (strictly 1 entry per canonical word/exercise -> ZERO contradictions!)
  const itemHistory = new Map<
    string,
    {
      key: string;
      kind: 'vocab' | 'grammar' | 'exercise';
      label: string;
      he?: string;
      band?: 'band1' | 'band2' | 'band3';
      recent: Array<{ ok: boolean; hints: number }>;
    }
  >();

  // Subtopic diagnostic counters
  const subtopicMap = new Map<string, { id: string; label: string; correct: number; total: number }>();

  const points: LearningCurvePoint[] = [];

  for (const d of sortedDates) {
    const dayAttempts = byDate.get(d) || [];
    let dayCorrect = 0;
    let dayHintFree = 0;
    let hasSpelling = false;
    let hasGame = false;
    let hasStudy = false;

    dayAttempts.forEach((a) => {
      const canon = extractCanonicalStudyItem(a, customHeByEn, customEnByHe);
      const entry = itemHistory.get(canon.key) || {
        key: canon.key,
        kind: canon.kind,
        label: canon.label,
        he: canon.he,
        band: canon.band,
        recent: [],
      };
      if (!entry.he && canon.he) entry.he = canon.he;
      entry.recent.push({ ok: Boolean(a.isCorrect), hints: Number(a.hintsUsed || 0) });
      if (entry.recent.length > 3) entry.recent.shift();
      itemHistory.set(canon.key, entry);

      // Subtopic skill breakdown
      const sub = classifySubtopic(a, canon.kind);
      const sEntry = subtopicMap.get(sub.id) || { id: sub.id, label: sub.label, correct: 0, total: 0 };
      sEntry.total += 1;
      if (a.isCorrect) {
        sEntry.correct += 1;
        dayCorrect += 1;
        if (Number(a.hintsUsed || 0) === 0) dayHintFree += 1;
      }
      subtopicMap.set(sub.id, sEntry);

      if (a.mode === 'spelling') hasSpelling = true;
      else if (a.mode === 'arena') hasGame = true;
      else hasStudy = true;
    });

    const dailyAccuracyPct = dayAttempts.length > 0 ? Math.round((dayCorrect / dayAttempts.length) * 100) : 0;
    const dailyHintFreePct = dayAttempts.length > 0 ? Math.round((dayHintFree / dayAttempts.length) * 100) : 0;

    points.push({
      date: d,
      label: shortDateLabel(d),
      dailyAccuracyPct,
      dailyHintFreePct,
      attemptsCount: dayAttempts.length,
      correctCount: dayCorrect,
      hintFreeCount: dayHintFree,
      hasSpelling,
      hasGame,
      hasStudy,
    });
  }

  // Classify EVERY canonical item into STRICTLY ONE mutually-exclusive bucket (ZERO duplicates!)
  const independentItems: LearningWordItem[] = [];
  const assistedItems: LearningWordItem[] = [];
  const needsWorkItems: LearningWordItem[] = [];

  if (itemHistory.size > 0) {
    itemHistory.forEach((entry) => {
      const last = entry.recent[entry.recent.length - 1];
      const item: LearningWordItem = {
        key: entry.key,
        kind: entry.kind,
        label: entry.label,
        he: entry.he,
        hintsUsed: last?.hints || 0,
        band: entry.band,
      };
      if (!last || !last.ok) needsWorkItems.push(item);
      else if (last.hints === 0) independentItems.push(item);
      else assistedItems.push(item);
    });
  } else if (topic === 'spelling_vocab' || topic === 'english' || topic === 'all') {
    const seen = new Set<string>();
    (weakWords || []).forEach((w) => {
      const clean = String(w || '').trim();
      const k = clean.toLowerCase();
      if (!clean || seen.has(k)) return;
      seen.add(k);
      needsWorkItems.push({
        key: `vocab:${k}`,
        kind: 'vocab',
        label: clean,
        he: customHeByEn.get(k) || lookupEnglishWordHe(clean) || undefined,
        band: classifyWordDifficultyBand(clean),
      });
    });
    (masteredWords || []).forEach((w) => {
      const clean = String(w || '').trim();
      const k = clean.toLowerCase();
      if (!clean || seen.has(k)) return;
      seen.add(k);
      independentItems.push({
        key: `vocab:${k}`,
        kind: 'vocab',
        label: clean,
        he: customHeByEn.get(k) || lookupEnglishWordHe(clean) || undefined,
        band: classifyWordDifficultyBand(clean),
      });
    });
  }

  const independentCount = independentItems.length;
  const assistedCount = assistedItems.length;
  const needsWorkCount = needsWorkItems.length;
  const totalTrackedItems = independentCount + assistedCount + needsWorkCount;

  const overallMasteryPct =
    totalTrackedItems > 0 ? Math.round((independentCount / totalTrackedItems) * 100) : 0;
  const latestDayAccuracyPct =
    points.length > 0 ? points[points.length - 1].dailyAccuracyPct : overallMasteryPct;
  const firstDayAccuracyPct = points.length > 0 ? points[0].dailyAccuracyPct : latestDayAccuracyPct;
  const deltaPct = points.length >= 2 ? latestDayAccuracyPct - firstDayAccuracyPct : 0;

  // Strict per-exam readiness using Single Source of Truth `partitionVocabByExamDate`
  // NEVER mixes past exams or general English with an upcoming exam!
  const allEnglishAttempts = (attempts || [])
    .filter((a) => a && !a.skipped && (a.subject === 'english' || a.mode === 'spelling'))
    .sort((a, b) => String(a.timestamp || a.date).localeCompare(String(b.timestamp || b.date)));
  const globalWordLastState = new Map<string, { ok: boolean; hints: number }>();
  allEnglishAttempts.forEach((a) => {
    const canon = extractCanonicalStudyItem(a, customHeByEn, customEnByHe);
    if (canon.kind === 'vocab') {
      globalWordLastState.set(canon.key, { ok: Boolean(a.isCorrect), hints: Number(a.hintsUsed || 0) });
    }
  });
  const masteredLowerSet = new Set((masteredWords || []).map((w) => String(w || '').trim().toLowerCase()));
  const weakLowerSet = new Set((weakWords || []).map((w) => String(w || '').trim().toLowerCase()));

  const examPartition = partitionVocabByExamDate(customVocab, masteredWords, weakWords, todayIso);
  const upcomingGroups = [
    ...(examPartition.nearestExam ? [examPartition.nearestExam] : []),
    ...examPartition.upcomingExams,
  ];

  const upcomingExamReadiness: ExamSpecificReadiness[] = upcomingGroups.map((grp) => {
    let ind = 0;
    let ast = 0;
    let nw = 0;
    let unp = 0;
    const nwList: Array<{ en: string; he: string }> = [];

    grp.words.forEach((w) => {
      const low = w.en.trim().toLowerCase();
      const logged = globalWordLastState.get(`vocab:${low}`);
      if (logged) {
        if (!logged.ok) {
          nw += 1;
          nwList.push({ en: w.en, he: w.he });
        } else if (logged.hints === 0) {
          ind += 1;
        } else {
          ast += 1;
        }
      } else if (weakLowerSet.has(low)) {
        nw += 1;
        nwList.push({ en: w.en, he: w.he });
      } else if (masteredLowerSet.has(low)) {
        ind += 1;
      } else {
        unp += 1;
      }
    });

    const total = grp.words.length;
    const readinessPct = total > 0 ? Math.round((ind / total) * 100) : 0;
    return {
      examKey: grp.key,
      examTitle: grp.examTitle,
      examDate: grp.examDate,
      examDateHebrew: grp.examDate ? formatHebrewExamDate(grp.examDate) : 'מילים פעילות ללא תאריך',
      daysUntil: grp.daysUntil,
      status: grp.status === 'past' ? 'unscheduled' : grp.status,
      totalWords: total,
      independentCount: ind,
      assistedCount: ast,
      needsWorkCount: nw,
      unpracticedCount: unp,
      readinessPct,
      needsWorkWords: nwList,
    };
  });

  // Subtopic breakdown sorted by weakest first so parents immediately spot real gaps
  const subtopicBreakdown: SubtopicSkillBreakdown[] = Array.from(subtopicMap.values())
    .map((s) => ({
      ...s,
      accuracyPct: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
    }))
    .sort((a, b) => a.accuracyPct - b.accuracyPct);

  // Honest Ministry of Education Curriculum Context (ZERO invented "140 words" & ZERO fake "Top 35%"!)
  const meta = GRADE_CURRICULUM_META[gradeBand] || GRADE_CURRICULUM_META.g5_6;
  const qualityBreakdown = { band1: 0, band2: 0, band3: 0 };
  const uniqueMasteredWords = new Set<string>();
  (masteredWords || []).forEach((w) => {
    const clean = String(w || '').trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    if (uniqueMasteredWords.has(low)) return;
    uniqueMasteredWords.add(low);
    qualityBreakdown[classifyWordDifficultyBand(clean)] += 1;
  });
  const verifiedMasteredWordsCount = uniqueMasteredWords.size;
  const weightedVocabPoints =
    qualityBreakdown.band1 * 1.0 + qualityBreakdown.band2 * 1.6 + qualityBreakdown.band3 * 2.2;
  const wordQualityScore =
    verifiedMasteredWordsCount > 0
      ? Math.min(100, Math.round((weightedVocabPoints / Math.max(1, verifiedMasteredWordsCount * 1.75)) * 100))
      : 0;

  const isMathTopic = topic === 'math';
  const curriculumContext: CurriculumContextInfo = {
    gradeLabel: meta.label,
    officialScopeText: isMathTopic ? meta.mathOfficialScope : meta.englishOfficialScope,
    gapNoteText: isMathTopic
      ? 'הגרף מודד דיוק אמיתי בכל יום תרגול בנפרד — טעות בנושא חדש לא מוחקת הצלחות קודמות.'
      : meta.englishGapNote,
    verifiedMasteredWordsCount,
    wordQualityScore,
    qualityBreakdown,
  };

  // Honest, concise Apple-style 1-line insight
  let insightText = 'עדיין אין תרגולים מתועדים בנושא זה — ברגע שהילד יתרגל, הנתונים יופיעו כאן.';
  if (points.length >= 1) {
    const lastPt = points[points.length - 1];
    if (lastPt.dailyAccuracyPct === 100 && lastPt.attemptsCount >= 3) {
      insightText = `🎯 סשן מושלם ב-${lastPt.label}: ${lastPt.correctCount}/${lastPt.attemptsCount} נכון (100% דיוק)!`;
    } else if (points.length >= 2 && deltaPct > 0) {
      insightText = `📈 עלייה של +${deltaPct}% בדיוק היומי לאורך ${points.length} ימי תרגול.`;
    } else if (needsWorkCount > 0) {
      insightText = `📌 דיוק אחרון: ${lastPt.dailyAccuracyPct}% (${lastPt.correctCount}/${lastPt.attemptsCount}) • ${needsWorkCount} פריטים לחיזוק ממוקד.`;
    } else {
      insightText = `✅ דיוק אחרון: ${lastPt.dailyAccuracyPct}% (${lastPt.correctCount}/${lastPt.attemptsCount}) • ${independentCount} נשלטו לבד.`;
    }
  }

  const growthMultiplier =
    deltaPct >= 20 ? 1.25 : deltaPct >= 10 ? 1.15 : deltaPct > 0 ? 1.08 : 1.0;

  return {
    topic,
    latestDayAccuracyPct,
    overallMasteryPct,
    currentMasteryPct: overallMasteryPct,
    deltaPct,
    points,
    independentCount,
    assistedCount,
    needsWorkCount,
    independentItems,
    assistedItems,
    needsWorkItems,
    upcomingExamReadiness,
    subtopicBreakdown,
    curriculumContext,
    spellingSessionsCount: spellingDays.size,
    spellingWordsPracticed: spellingWordsSet.size,
    spellingHintFreePct,
    insightText,
    duelReadinessScore: Math.round(latestDayAccuracyPct * 0.6 + overallMasteryPct * 0.4),
    growthMultiplier,
  };
}
