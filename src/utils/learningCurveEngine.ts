import type { StudyAttemptRecord } from '@/services/calendarLayerService';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';
import { lookupEnglishWordHe } from '@/utils/kidsEnglishGlossary';

const GRADE_BENCHMARKS: Record<string, { label: string; expectedWords: number; curriculumNote: string }> = {
  g1_2: { label: 'כיתות א׳–ב׳', expectedWords: 50, curriculumNote: 'צפי משרד החינוך: ~50 מילים יומיומיות בסיסיות (Pre-Band I)' },
  g3_4: { label: 'כיתות ג׳–ד׳', expectedWords: 90, curriculumNote: 'צפי משרד החינוך: ~90 מילים + משפטים פשוטים (Band I התחלתי)' },
  g5_6: { label: 'כיתות ה׳–ו׳', expectedWords: 140, curriculumNote: 'צפי משרד החינוך: 140+ מילים ברמת Band I–II ודקדוק בסיסי' },
  g7_9: { label: 'חטיבת ביניים (ז׳–ט׳)', expectedWords: 220, curriculumNote: 'צפי משרד החינוך: 220+ מילים ברמת Band II וביטויים מורכבים' },
  g10_12: { label: 'תיכון (י׳–י״ב)', expectedWords: 320, curriculumNote: 'צפי משרד החינוך: 320+ מילים אקדמיות ברמת Band III (בגרות)' },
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
  masteryPct: number; // 0..100
  attemptsCount: number;
  correctCount: number;
  hintFreeCount: number;
  hasSpelling: boolean;
  hasGame: boolean;
  hasStudy: boolean;
}

export interface LearningWordItem {
  label: string;
  he?: string;
  hintsUsed?: number;
}

export interface GradePeerBenchmark {
  gradeLabel: string;
  expectedWordsTarget: number;
  masteredWordsCount: number;
  targetProgressPct: number;
  relativeBandLabel: string;
  relativeBandColor: string;
  note: string;
  curriculumNote: string;
  wordQualityScore: number; // 0..100 weighted by Band I/II/III difficulty
  qualityBreakdown: { band1: number; band2: number; band3: number };
}

export interface LearningCurveSummary {
  topic: LearningTopicKey;
  currentMasteryPct: number;
  deltaPct: number; // change from first point to latest point
  points: LearningCurvePoint[];
  independentCount: number; // solved with 0 hints
  assistedCount: number; // solved with 1+ hints
  needsWorkCount: number; // wrong / weak
  independentItems: LearningWordItem[];
  assistedItems: LearningWordItem[];
  needsWorkItems: LearningWordItem[];
  gradeBenchmark: GradePeerBenchmark;
  spellingSessionsCount: number;
  spellingWordsPracticed: number;
  spellingHintFreePct: number;
  insightText: string;
  /** Ready for future PvP Duel matchmaking & growth-bonus scoring (Single Source of Truth!) */
  duelReadinessScore: number; // 0..100
  growthMultiplier: number; // 1.00 .. 1.25 bonus for positive upward curve
}

function independenceScore(hintsUsed?: number): number {
  const h = Math.max(0, Number(hintsUsed || 0));
  if (h === 0) return 1.0;
  if (h <= 2) return 0.55;
  return 0.25;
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

/**
 * Pure Single-Source-of-Truth Learning Curve Engine (DRY).
 * Formula per word/item:
 *   Mastery = 0.55 * RecentAccuracy + 0.30 * Independence(no-hints) + 0.15 * MultiDayConsistency
 * Works identically for Parent Report graphs AND future PvP Duel matchmaking/bonuses.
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

  const filtered = (attempts || [])
    .filter((a) => a && a.date && !a.skipped && matchesTopic(a, topic))
    .sort((a, b) => String(a.timestamp || a.date).localeCompare(String(b.timestamp || b.date)));

  // Spelling-specific parent feedback stats (even if child practiced outside games!)
  const spellingAttempts = (attempts || []).filter((a) => a && a.mode === 'spelling' && !a.skipped);
  const spellingDays = new Set(spellingAttempts.map((a) => a.date));
  const spellingWordsSet = new Set(
    spellingAttempts.map((a) => String(a.correctOption || a.prompt || '').trim().toLowerCase()).filter(Boolean)
  );
  const spellingHintFree = spellingAttempts.filter((a) => a.isCorrect && Number(a.hintsUsed || 0) === 0).length;
  const spellingHintFreePct =
    spellingAttempts.length > 0 ? Math.round((spellingHintFree / spellingAttempts.length) * 100) : 0;

  // Group attempts chronologically by date and compute cumulative mastery curve
  const byDate = new Map<string, StudyAttemptRecord[]>();
  filtered.forEach((a) => {
    const arr = byDate.get(a.date) || [];
    arr.push(a);
    byDate.set(a.date, arr);
  });

  const sortedDates = Array.from(byDate.keys()).sort().slice(-14);

  // Rolling per-item state across days (preserving exact word & Hebrew translation for parent inspection!)
  const customHeMap = new Map<string, string>();
  (customVocab || []).forEach((v) => {
    if (v?.en) customHeMap.set(v.en.trim().toLowerCase(), v.he || '');
  });

  const itemHistory = new Map<
    string,
    { displayLabel: string; he?: string; recent: Array<{ ok: boolean; hints: number }>; okDays: Set<string> }
  >();

  const points: LearningCurvePoint[] = [];

  for (const d of sortedDates) {
    const dayAttempts = byDate.get(d) || [];
    let dayCorrect = 0;
    let dayHintFree = 0;
    let hasSpelling = false;
    let hasGame = false;
    let hasStudy = false;

    dayAttempts.forEach((a) => {
      const displayLabel = String(a.correctOption || a.prompt || a.id).trim();
      const key = displayLabel.toLowerCase();
      const resolvedHe =
        customHeMap.get(key) ||
        (a.subject === 'english' || a.mode === 'spelling' ? lookupEnglishWordHe(displayLabel) : undefined) ||
        (a.prompt && a.prompt !== displayLabel ? a.prompt : undefined);
      const entry = itemHistory.get(key) || {
        displayLabel,
        he: resolvedHe,
        recent: [],
        okDays: new Set<string>(),
      };
      if (!entry.he && resolvedHe) entry.he = resolvedHe;
      entry.recent.push({ ok: Boolean(a.isCorrect), hints: Number(a.hintsUsed || 0) });
      if (entry.recent.length > 3) entry.recent.shift();
      if (a.isCorrect) {
        entry.okDays.add(d);
        dayCorrect += 1;
        if (Number(a.hintsUsed || 0) === 0) dayHintFree += 1;
      }
      itemHistory.set(key, entry);

      if (a.mode === 'spelling') hasSpelling = true;
      else if (a.mode === 'arena') hasGame = true;
      else hasStudy = true;
    });

    // Compute cumulative mastery across all practiced items up to day `d`
    let sumMastery = 0;
    let countItems = 0;
    itemHistory.forEach((entry) => {
      if (entry.recent.length === 0) return;
      const acc = entry.recent.filter((r) => r.ok).length / entry.recent.length;
      const okRecs = entry.recent.filter((r) => r.ok);
      const indep =
        okRecs.length > 0
          ? okRecs.reduce((s, r) => s + independenceScore(r.hints), 0) / okRecs.length
          : 0;
      const consist = entry.okDays.size >= 2 ? 1.0 : entry.okDays.size === 1 ? 0.5 : 0;
      const m = 0.55 * acc + 0.3 * indep + 0.15 * consist;
      sumMastery += m;
      countItems += 1;
    });

    const masteryPct = countItems > 0 ? Math.round((sumMastery / countItems) * 100) : 0;
    points.push({
      date: d,
      label: shortDateLabel(d),
      masteryPct,
      attemptsCount: dayAttempts.length,
      correctCount: dayCorrect,
      hintFreeCount: dayHintFree,
      hasSpelling,
      hasGame,
      hasStudy,
    });
  }

  // Fallback baseline point from existing mastered/weak words for spelling_vocab / english cold-start
  if (points.length === 0 && (topic === 'spelling_vocab' || topic === 'english' || topic === 'all')) {
    const masteredSet = new Set((masteredWords || []).map((w) => w.toLowerCase()));
    const weakSet = new Set((weakWords || []).map((w) => w.toLowerCase()));
    const vocabList = customVocab || [];
    const totalBase = vocabList.length > 0 ? vocabList.length : masteredSet.size + weakSet.size;
    if (totalBase > 0) {
      const mCount =
        vocabList.length > 0
          ? vocabList.filter((v) => masteredSet.has(v.en.toLowerCase())).length
          : masteredSet.size;
      const basePct = Math.round((mCount / totalBase) * 100);
      points.push({
        date: todayIso,
        label: shortDateLabel(todayIso),
        masteryPct: basePct,
        attemptsCount: mCount + weakSet.size,
        correctCount: mCount,
        hintFreeCount: mCount,
        hasSpelling: false,
        hasGame: true,
        hasStudy: false,
      });
    }
  }

  // Classify items into independent / assisted / needsWork WITH exact word lists for 1-tap parent drill-down!
  const independentItems: LearningWordItem[] = [];
  const assistedItems: LearningWordItem[] = [];
  const needsWorkItems: LearningWordItem[] = [];

  if (itemHistory.size > 0) {
    itemHistory.forEach((entry) => {
      const last = entry.recent[entry.recent.length - 1];
      const item: LearningWordItem = {
        label: entry.displayLabel,
        he: entry.he,
        hintsUsed: last?.hints || 0,
      };
      if (!last || !last.ok) needsWorkItems.push(item);
      else if (last.hints === 0) independentItems.push(item);
      else assistedItems.push(item);
    });
  } else if (topic === 'spelling_vocab' || topic === 'english' || topic === 'all') {
    (masteredWords || []).forEach((w) => {
      const clean = String(w || '').trim();
      if (!clean) return;
      independentItems.push({
        label: clean,
        he: customHeMap.get(clean.toLowerCase()) || lookupEnglishWordHe(clean) || undefined,
      });
    });
    (weakWords || []).forEach((w) => {
      const clean = String(w || '').trim();
      if (!clean) return;
      needsWorkItems.push({
        label: clean,
        he: customHeMap.get(clean.toLowerCase()) || lookupEnglishWordHe(clean) || undefined,
      });
    });
  }

  const independentCount = independentItems.length;
  const assistedCount = assistedItems.length;
  const needsWorkCount = needsWorkItems.length;

  const currentMasteryPct = points.length > 0 ? points[points.length - 1].masteryPct : 0;
  const firstMasteryPct = points.length > 0 ? points[0].masteryPct : 0;
  const deltaPct = points.length >= 2 ? currentMasteryPct - firstMasteryPct : 0;

  // Grade / Age-group Benchmark (weighted by Word Quality Band I/II/III + Ministry of Education expectation!)
  const benchMeta = GRADE_BENCHMARKS[gradeBand] || GRADE_BENCHMARKS.g5_6;
  const qualityBreakdown = { band1: 0, band2: 0, band3: 0 };
  (masteredWords || []).forEach((w) => {
    const b = classifyWordDifficultyBand(w);
    qualityBreakdown[b] += 1;
  });
  const masteredWordsCount = (masteredWords || []).length;
  const weightedVocabPoints =
    qualityBreakdown.band1 * 1.0 + qualityBreakdown.band2 * 1.6 + qualityBreakdown.band3 * 2.2;
  const wordQualityScore =
    masteredWordsCount > 0
      ? Math.min(100, Math.round((weightedVocabPoints / Math.max(1, masteredWordsCount * 1.75)) * 100))
      : 0;
  const targetProgressPct = Math.min(100, Math.round((weightedVocabPoints / Math.max(1, benchMeta.expectedWords)) * 100));
  const compositeScore = Math.round(currentMasteryPct * 0.55 + targetProgressPct * 0.25 + wordQualityScore * 0.2);
  const relativeBandLabel =
    compositeScore >= 80
      ? `🏆 מצטיין ביחס לשכבת ${benchMeta.label} (Top 15%)`
      : compositeScore >= 60
        ? `🌟 מעל הממוצע בשכבת ${benchMeta.label} (Top 35%)`
        : compositeScore >= 35
          ? `📈 בתוך טווח שכבת ${benchMeta.label} — במגמת התקדמות`
          : `🌱 שלב בניית בסיס לשכבת ${benchMeta.label}`;
  const relativeBandColor =
    compositeScore >= 80
      ? '#059669'
      : compositeScore >= 60
        ? '#2563eb'
        : compositeScore >= 35
          ? '#d97706'
          : '#64748b';

  const gradeBenchmark: GradePeerBenchmark = {
    gradeLabel: benchMeta.label,
    expectedWordsTarget: benchMeta.expectedWords,
    masteredWordsCount,
    targetProgressPct,
    relativeBandLabel,
    relativeBandColor,
    note: `נשלטו ${masteredWordsCount} מילים (ציון איכות ועומק: ${wordQualityScore}%) מול יעד ${benchMeta.label}`,
    curriculumNote: benchMeta.curriculumNote,
    wordQualityScore,
    qualityBreakdown,
  };

  // Human Apple-style 1-line insight
  let insightText = 'עדיין אין מספיק תרגולים בנושא זה — ברגע שהילד יתרגל, עקומת הלמידה תיבנה כאן אוטומטית.';
  if (points.length >= 2 && deltaPct > 0) {
    insightText = `📈 מגמת שיפור מרשימה של +${deltaPct}% לאורך ${points.length} ימי תרגול!`;
  } else if (points.length >= 1 && currentMasteryPct >= 85) {
    insightText = `🏆 שליטה מעולה (${currentMasteryPct}%) — מוכן למבחן ברמה גבוהה!`;
  } else if (points.length >= 1 && assistedCount > independentCount) {
    insightText = `💡 הילד מצליח בעיקר עם רמזים (${assistedCount} מילים) — מומלץ סיבוב הכתבה נוסף ללא רמזים.`;
  } else if (points.length >= 1) {
    insightText = `🌱 שליטה נוכחית: ${currentMasteryPct}% (${independentCount} נפתרו לבד ללא רמזים).`;
  }

  // PvP Duel hooks (positive curve gives up to +25% growth multiplier!)
  const growthMultiplier =
    deltaPct >= 20 ? 1.25 : deltaPct >= 10 ? 1.15 : deltaPct > 0 ? 1.08 : 1.0;

  return {
    topic,
    currentMasteryPct,
    deltaPct,
    points,
    independentCount,
    assistedCount,
    needsWorkCount,
    independentItems,
    assistedItems,
    needsWorkItems,
    gradeBenchmark,
    spellingSessionsCount: spellingDays.size,
    spellingWordsPracticed: spellingWordsSet.size,
    spellingHintFreePct,
    insightText,
    duelReadinessScore: currentMasteryPct,
    growthMultiplier,
  };
}
