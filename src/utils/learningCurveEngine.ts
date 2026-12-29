import type { StudyAttemptRecord } from '@/services/calendarLayerService';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';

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

export interface LearningCurveSummary {
  topic: LearningTopicKey;
  currentMasteryPct: number;
  deltaPct: number; // change from first point to latest point
  points: LearningCurvePoint[];
  independentCount: number; // solved with 0 hints
  assistedCount: number; // solved with 1+ hints
  needsWorkCount: number; // wrong / weak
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
}): LearningCurveSummary {
  const {
    attempts = [],
    customVocab = [],
    masteredWords = [],
    weakWords = [],
    topic,
    todayIso,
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

  // Rolling per-item state across days
  const itemHistory = new Map<
    string,
    { recent: Array<{ ok: boolean; hints: number }>; okDays: Set<string> }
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
      const key = String(a.correctOption || a.prompt || a.id).trim().toLowerCase();
      const entry = itemHistory.get(key) || { recent: [], okDays: new Set<string>() };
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

  // Classify items into independent / assisted / needsWork
  let independentCount = 0;
  let assistedCount = 0;
  let needsWorkCount = 0;

  if (itemHistory.size > 0) {
    itemHistory.forEach((entry) => {
      const last = entry.recent[entry.recent.length - 1];
      if (!last || !last.ok) needsWorkCount += 1;
      else if (last.hints === 0) independentCount += 1;
      else assistedCount += 1;
    });
  } else if (topic === 'spelling_vocab' || topic === 'english' || topic === 'all') {
    independentCount = masteredWords.length;
    needsWorkCount = weakWords.length;
  }

  const currentMasteryPct = points.length > 0 ? points[points.length - 1].masteryPct : 0;
  const firstMasteryPct = points.length > 0 ? points[0].masteryPct : 0;
  const deltaPct = points.length >= 2 ? currentMasteryPct - firstMasteryPct : 0;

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
    spellingSessionsCount: spellingDays.size,
    spellingWordsPracticed: spellingWordsSet.size,
    spellingHintFreePct,
    insightText,
    duelReadinessScore: currentMasteryPct,
    growthMultiplier,
  };
}
