/**
 * Exam-Date-Aware Vocabulary Priority Engine & 12-Year-Old Smart Rule Hint Generator
 * (Single Source of Truth — Rules 2, 4, 7, 8, 13).
 *
 * Powers:
 * - Nearest upcoming exam priority (~80%) until `examDate` passes
 * - Automatic mastery spillover (once >= 80% of Exam #1 words are mastered, introduces Exam #2!)
 * - Cumulative long-term archive for past exams (Spaced Repetition, never deleted!)
 * - Full-rule pedagogical hints with `[[highlight]]` tags tailored for a 12-year-old
 */

export const CUSTOM_PARENT_VOCAB_UNIT_ID = 'en_custom_parent_vocab';

export interface KidsCustomVocabItem {
  en: string;
  he: string;
  /** Optional YYYY-MM-DD exam date linked from the Calendar event */
  examDate?: string;
  /** Optional exam title (e.g. "מבחן הכתבה באנגלית") */
  examTitle?: string;
  /** Optional calendar event ID this word was extracted from */
  examEventId?: string;
  /** ISO date when added */
  addedAt?: string;
}

export interface ExamVocabGroup {
  key: string;
  examDate?: string;
  examTitle: string;
  words: KidsCustomVocabItem[];
  masteredCount: number;
  masteryPercent: number;
  daysUntil?: number;
  status: 'nearest' | 'upcoming' | 'unscheduled' | 'past';
}

export interface ExamVocabPartition {
  nearestExam: ExamVocabGroup | null;
  upcomingExams: ExamVocabGroup[];
  unscheduledWords: KidsCustomVocabItem[];
  pastArchive: ExamVocabGroup[];
  /** Ordered smart priority pool: nearest exam unmastered/weak FIRST, then spillover to next exam, then archive */
  priorityPool: KidsCustomVocabItem[];
  /** Total unique words across all groups */
  totalCount: number;
}

export function getTodayYmd(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86400000);
}

export function formatHebrewExamDate(ymd?: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return 'ללא תאריך מבחן';
  const [y, m, d] = ymd.split('-').map(Number);
  const months = [
    'בינואר',
    'בפברואר',
    'במרץ',
    'באפריל',
    'במאי',
    'ביוני',
    'ביולי',
    'באוגוסט',
    'בספטמבר',
    'באוקטובר',
    'בנובמבר',
    'בדצמבר',
  ];
  return `${d} ${months[(m - 1) % 12]} ${y}`;
}

/**
 * Cleans legacy/ghost focus unit IDs (e.g. old `'custom_parent_vocab'` -> `'en_custom_parent_vocab'`).
 */
export function normalizeFocusUnitIds(ids?: string[]): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const id = raw === 'custom_parent_vocab' ? CUSTOM_PARENT_VOCAB_UNIT_ID : String(raw || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Partitions all parent custom English vocabulary items by exam date & child mastery.
 * Guarantees nearest upcoming exam gets top priority, spills over smoothly to the next exam once >= 80% mastered,
 * and preserves all past exams in the cumulative long-term archive.
 */
export function partitionVocabByExamDate(
  items: KidsCustomVocabItem[] | undefined,
  masteredWords: string[] | undefined = [],
  weakWords: string[] | undefined = [],
  todayYmd: string = getTodayYmd()
): ExamVocabPartition {
  const clean: KidsCustomVocabItem[] = [];
  const seenEn = new Set<string>();
  for (const item of items || []) {
    const en = String(item?.en || '').trim();
    const he = String(item?.he || '').trim();
    if (!en || !he) continue;
    const key = en.toLowerCase();
    if (seenEn.has(key)) continue;
    seenEn.add(key);
    clean.push({
      en,
      he,
      ...(item.examDate ? { examDate: item.examDate } : {}),
      ...(item.examTitle ? { examTitle: item.examTitle } : {}),
      ...(item.examEventId ? { examEventId: item.examEventId } : {}),
      ...(item.addedAt ? { addedAt: item.addedAt } : {}),
    });
  }

  const masteredSet = new Set((masteredWords || []).map((w) => String(w || '').trim().toLowerCase()));
  const weakSet = new Set((weakWords || []).map((w) => String(w || '').trim().toLowerCase()));

  const upcomingMap = new Map<string, KidsCustomVocabItem[]>();
  const pastMap = new Map<string, KidsCustomVocabItem[]>();
  const unscheduledWords: KidsCustomVocabItem[] = [];

  for (const item of clean) {
    if (item.examDate && /^\d{4}-\d{2}-\d{2}$/.test(item.examDate)) {
      if (item.examDate >= todayYmd) {
        const arr = upcomingMap.get(item.examDate) || [];
        arr.push(item);
        upcomingMap.set(item.examDate, arr);
      } else {
        const arr = pastMap.get(item.examDate) || [];
        arr.push(item);
        pastMap.set(item.examDate, arr);
      }
    } else {
      unscheduledWords.push(item);
    }
  }

  const buildGroup = (
    dateKey: string | undefined,
    words: KidsCustomVocabItem[],
    status: ExamVocabGroup['status']
  ): ExamVocabGroup => {
    const masteredCount = words.filter((w) => masteredSet.has(w.en.toLowerCase())).length;
    const masteryPercent = words.length > 0 ? Math.round((masteredCount / words.length) * 100) : 0;
    const titleFromWord = words.find((w) => w.examTitle)?.examTitle;
    return {
      key: dateKey || 'unscheduled',
      examDate: dateKey,
      examTitle: titleFromWord || (dateKey ? `מבחן באנגלית (${formatHebrewExamDate(dateKey)})` : 'מילים אישיות פעילות'),
      words,
      masteredCount,
      masteryPercent,
      daysUntil: dateKey ? diffDaysYmd(todayYmd, dateKey) : undefined,
      status,
    };
  };

  const sortedUpcomingDates = Array.from(upcomingMap.keys()).sort((a, b) => a.localeCompare(b));
  const sortedPastDates = Array.from(pastMap.keys()).sort((a, b) => b.localeCompare(a));

  let nearestExam: ExamVocabGroup | null = null;
  const upcomingExams: ExamVocabGroup[] = [];

  if (sortedUpcomingDates.length > 0) {
    nearestExam = buildGroup(sortedUpcomingDates[0], upcomingMap.get(sortedUpcomingDates[0]) || [], 'nearest');
    for (let i = 1; i < sortedUpcomingDates.length; i++) {
      upcomingExams.push(buildGroup(sortedUpcomingDates[i], upcomingMap.get(sortedUpcomingDates[i]) || [], 'upcoming'));
    }
  } else if (unscheduledWords.length > 0) {
    // If no exam date was set yet, treat unscheduled parent words as active priority!
    nearestExam = buildGroup(undefined, unscheduledWords, 'unscheduled');
  }

  const pastArchive: ExamVocabGroup[] = sortedPastDates.map((d) =>
    buildGroup(d, pastMap.get(d) || [], 'past')
  );

  // Build weighted priority pool:
  // 1. Weak / unmastered words from the nearest exam FIRST
  // 2. Remaining words from the nearest exam
  // 3. If nearest exam is >= 80% mastered (or has < 5 words), automatically spill over into Exam #2!
  // 4. Unscheduled active words & past archive for long-term retention
  const sortByNeed = (arr: KidsCustomVocabItem[]) =>
    [...arr].sort((a, b) => {
      const aWeak = weakSet.has(a.en.toLowerCase()) ? 0 : masteredSet.has(a.en.toLowerCase()) ? 2 : 1;
      const bWeak = weakSet.has(b.en.toLowerCase()) ? 0 : masteredSet.has(b.en.toLowerCase()) ? 2 : 1;
      return aWeak - bWeak;
    });

  const priorityPool: KidsCustomVocabItem[] = [];
  const addedKeys = new Set<string>();
  const pushUnique = (list: KidsCustomVocabItem[]) => {
    for (const w of list) {
      const k = w.en.toLowerCase();
      if (addedKeys.has(k)) continue;
      addedKeys.add(k);
      priorityPool.push(w);
    }
  };

  if (nearestExam) {
    const nearestSorted = sortByNeed(nearestExam.words);
    if (nearestExam.masteryPercent >= 80 && upcomingExams.length > 0) {
      // Auto-Spillover! Interleave nearest exam review + next upcoming exam words
      const nextSorted = sortByNeed(upcomingExams[0].words);
      const maxLen = Math.max(nearestSorted.length, nextSorted.length);
      for (let i = 0; i < maxLen; i++) {
        if (nearestSorted[i]) pushUnique([nearestSorted[i]]);
        if (nextSorted[i]) pushUnique([nextSorted[i]]);
      }
    } else {
      pushUnique(nearestSorted);
    }
  }

  // Add remaining upcoming exams, unscheduled words, and past archive
  for (const ex of upcomingExams) {
    pushUnique(sortByNeed(ex.words));
  }
  if (sortedUpcomingDates.length > 0 && unscheduledWords.length > 0) {
    pushUnique(sortByNeed(unscheduledWords));
  }
  for (const ar of pastArchive) {
    pushUnique(sortByNeed(ar.words));
  }

  return {
    nearestExam,
    upcomingExams,
    unscheduledWords: sortedUpcomingDates.length > 0 ? unscheduledWords : [],
    pastArchive,
    priorityPool,
    totalCount: clean.length,
  };
}

const VERIFIED_MASTERY_STORAGE_KEY = 'smartshare_verified_mastery_v1';

export interface VerifiedMasteryEntry {
  hits: number;
  misses: number;
  streak: number;
  lastAskedAt: number;
}

export function getVerifiedMasteryMap(): Record<string, VerifiedMasteryEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VERIFIED_MASTERY_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, VerifiedMasteryEntry>) : {};
  } catch {
    return {};
  }
}

/**
 * Anti-Guessing Spaced-Repetition Tracker:
 * - A word/item is ONLY "Verified Mastered" once answered right >= 2 times with streak >= 2 (eliminates lucky guesses!).
 * - Any wrong answer on a retention check resets streak to 0 so the algorithm drills it again immediately!
 */
export function recordVerifiedStudyOutcome(keyRaw: string, isCorrect: boolean): void {
  if (typeof window === 'undefined') return;
  const key = String(keyRaw || '').trim().toLowerCase();
  if (!key) return;
  try {
    const map = getVerifiedMasteryMap();
    const cur = map[key] || { hits: 0, misses: 0, streak: 0, lastAskedAt: 0 };
    map[key] = {
      hits: isCorrect ? cur.hits + 1 : cur.hits,
      misses: isCorrect ? cur.misses : cur.misses + 1,
      streak: isCorrect ? cur.streak + 1 : 0,
      lastAskedAt: Date.now(),
    };
    window.localStorage.setItem(VERIFIED_MASTERY_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export function isVerifiedMastered(keyRaw: string, verifiedMap: Record<string, VerifiedMasteryEntry>): boolean {
  const rec = verifiedMap[String(keyRaw || '').trim().toLowerCase()];
  if (!rec) return false;
  return rec.hits >= 2 && rec.streak >= 2;
}

/**
 * Picks the active exam-weighted vocabulary list & smart adaptive subject schedule for question generation.
 * - Anti-guessing: counts a word as truly ready ONLY when verified (>= 2 correct streak) OR mastered with no recent misses!
 * - Imminent upcoming exam (<= 10 days) & readiness < 80%: concentrates ~75% on exam subject (drilling weak/unverified + 20% retention checks!).
 * - Ready (>= 80% verified) & exam hasn't passed yet: tapers smoothly to ~40% maintenance review until exam passes!
 * - Past / No upcoming exam: balanced multi-subject learning!
 */
export function selectActiveExamVocabPool(
  items: KidsCustomVocabItem[] | undefined,
  masteredWords?: string[],
  weakWords?: string[]
): {
  words: KidsCustomVocabItem[];
  retentionWords: KidsCustomVocabItem[];
  label: string;
  readinessPercent: number;
  isUpcomingExamActive: boolean;
  recommendedMixCycle: Array<'math' | 'english' | 'hebrew'>;
} {
  const verifiedMap = getVerifiedMasteryMap();
  const verifiedMasteredList = Array.from(
    new Set([
      ...(masteredWords || []).filter((w) => {
        const rec = verifiedMap[String(w || '').trim().toLowerCase()];
        return !rec || rec.streak >= 2;
      }),
      ...Object.entries(verifiedMap)
        .filter(([, r]) => r.hits >= 2 && r.streak >= 2)
        .map(([k]) => k),
    ])
  );
  const weakFromMissed = Object.entries(verifiedMap)
    .filter(([, r]) => r.misses > 0 && r.streak < 2)
    .map(([k]) => k);
  const combinedWeak = Array.from(new Set([...(weakWords || []), ...weakFromMissed]));

  const part = partitionVocabByExamDate(items, verifiedMasteredList, combinedWeak);
  const balancedMix: Array<'math' | 'english' | 'hebrew'> = ['math', 'english', 'hebrew'];

  if (part.totalCount === 0) {
    return {
      words: [],
      retentionWords: [],
      label: '',
      readinessPercent: 100,
      isUpcomingExamActive: false,
      recommendedMixCycle: balancedMix,
    };
  }

  const nearest = part.nearestExam;
  const isUpcomingActive = Boolean(
    nearest && nearest.words.length >= 4 && (nearest.daysUntil === undefined || (nearest.daysUntil >= 0 && nearest.daysUntil <= 14))
  );
  const readiness = nearest ? nearest.masteryPercent : 0;

  // Dynamic calendar-exam-aware subject mix for 'mix' ("הכל") mode:
  // - Not ready (<80%) for an upcoming exam -> 75% exam focus (6/8) + 25% Math/Hebrew
  // - Ready (>=80%) before exam date passes -> tapers down to 40% maintenance (2/5) + 60% Math/Hebrew!
  const recommendedMixCycle: Array<'math' | 'english' | 'hebrew'> = isUpcomingActive
    ? readiness < 80
      ? ['english', 'english', 'english', 'math', 'english', 'english', 'english', 'hebrew']
      : ['english', 'math', 'hebrew', 'english', 'math']
    : balancedMix;

  const verifiedSet = new Set(verifiedMasteredList.map((w) => String(w || '').trim().toLowerCase()));
  const activeWords =
    nearest && nearest.words.length >= 4
      ? nearest.masteryPercent >= 80 && part.upcomingExams.length > 0
        ? [...nearest.words, ...part.upcomingExams[0].words]
        : nearest.words
      : part.priorityPool;

  const retentionWords = activeWords.filter((w) => verifiedSet.has(w.en.toLowerCase()));
  const label =
    nearest && nearest.words.length >= 4
      ? nearest.masteryPercent >= 80 && part.upcomingExams.length > 0
        ? '📝 למבחן הקרוב + הבא:'
        : nearest.examDate
          ? `📝 למבחן (${formatHebrewExamDate(nearest.examDate)} • מוכנות ${readiness}%):`
          : `📝 למבחן (מוכנות ${readiness}%):`
      : '📝 מאוצר המילים שלך:';

  return {
    words: activeWords,
    retentionWords,
    label,
    readinessPercent: readiness,
    isUpcomingExamActive: isUpcomingActive,
    recommendedMixCycle,
  };
}

/**
 * Generates a crystal-clear, 12-year-old-friendly pedagogical hint teaching the FULL rule
 * with `[[...]]` highlights marking the exact relevant pronoun/keyword in the current question!
 *
 * Example: For `She ___ a good student.` ->
 * `כלל To Be: I → am | He / [[She]] / It → is | You / We / They → are. שים לב מי הנושא במשפט!`
 */
export function buildSmartRuleHint(
  prompt: string,
  correctAnswer: string,
  subject: 'math' | 'english' | 'hebrew'
): string {
  const p = String(prompt || '');
  const ans = String(correctAnswer || '').trim();
  const ansLower = ans.toLowerCase();

  if (subject === 'english') {
    // 1. Detect subject pronoun in an English fill-in-the-blank sentence
    const quoteMatch = p.match(/"([^"]+)"/);
    const sentence = quoteMatch ? quoteMatch[1] : p;
    const sLower = sentence.toLowerCase();

    const detectPronounGroup = (): 'I' | 'He' | 'She' | 'It' | 'You' | 'We' | 'They' | null => {
      if (/\bi\b/i.test(sentence)) return 'I';
      if (/\bshe\b|\bmom\b|\bmother\b|\bsister\b|\banna\b|\bshira\b|\bnoa\b|\btamar\b|\bgirl\b/i.test(sentence)) return 'She';
      if (/\bhe\b|\bdad\b|\bfather\b|\bbrother\b|\bdan\b|\btom\b|\bboy\b|\bman\b/i.test(sentence)) return 'He';
      if (/\bthey\b|\bfriends\b|\bchildren\b|\bkids\b|\bparents\b|\bstudents\b|\band\b/i.test(sentence)) return 'They';
      if (/\bwe\b/i.test(sentence)) return 'We';
      if (/\byou\b/i.test(sentence)) return 'You';
      if (/\bit\b|\bdog\b|\bcat\b|\bschool\b|\bweather\b|\bcar\b|\bteacher\b|\bbook\b/i.test(sentence)) return 'It';
      return null;
    };

    const pron = detectPronounGroup();

    // Rule A: To Be (am / is / are / was / were)
    if (['am', 'is', 'are'].includes(ansLower) && sentence.includes('___')) {
      const iPart = pron === 'I' ? '[[I]] → am' : 'I → am';
      const heSheIt =
        pron === 'He'
          ? '[[He]] / She / It → is'
          : pron === 'She'
            ? 'He / [[She]] / It → is'
            : pron === 'It'
              ? 'He / She / [[It]] → is'
              : 'He / She / It → is';
      const pluralPart =
        pron === 'You'
          ? '[[You]] / We / They → are'
          : pron === 'We'
            ? 'You / [[We]] / They → are'
            : pron === 'They'
              ? 'You / We / [[They]] → are'
              : 'You / We / They → are';
      return `כלל פועל To Be (הווה): ${iPart} | ${heSheIt} | ${pluralPart}. בדוק מי הנושא במשפט!`;
    }

    if (['was', 'were'].includes(ansLower) && sentence.includes('___')) {
      const singPart =
        pron === 'I'
          ? '[[I]] / He / She / It → was'
          : pron === 'He'
            ? 'I / [[He]] / She / It → was'
            : pron === 'She'
              ? 'I / He / [[She]] / It → was'
              : pron === 'It'
                ? 'I / He / She / [[It]] → was'
                : 'I / He / She / It → was';
      const plurPart =
        pron === 'You'
          ? '[[You]] / We / They → were'
          : pron === 'We'
            ? 'You / [[We]] / They → were'
            : pron === 'They'
              ? 'You / We / [[They]] → were'
              : 'You / We / They → were';
      return `כלל To Be בעבר: ${singPart} | ${plurPart}. זהה האם הנושא יחיד או רבים!`;
    }

    // Rule B: Have / Has
    if (['have', 'has'].includes(ansLower) && sentence.includes('___')) {
      const hasPart =
        pron === 'He'
          ? '[[He]] / She / It → has'
          : pron === 'She'
            ? 'He / [[She]] / It → has'
            : pron === 'It'
              ? 'He / She / [[It]] → has'
              : 'He / She / It → has';
      const havePart =
        pron === 'I'
          ? '[[I]] / You / We / They → have'
          : pron === 'You'
            ? 'I / [[You]] / We / They → have'
            : pron === 'We'
              ? 'I / You / [[We]] / They → have'
              : pron === 'They'
                ? 'I / You / We / [[They]] → have'
                : 'I / You / We / They → have';
      return `כלל Have / Has (יש ל...): ${havePart} | ${hasPart}.`;
    }

    // Rule C: Do / Does / Don't / Doesn't
    if (['do', 'does', "don't", "doesn't"].includes(ansLower)) {
      const doesPart =
        pron === 'He'
          ? '[[He]] / She / It → does / doesn\'t'
          : pron === 'She'
            ? 'He / [[She]] / It → does / doesn\'t'
            : pron === 'It'
              ? 'He / She / [[It]] → does / doesn\'t'
              : 'He / She / It → does / doesn\'t';
      const doPart =
        pron === 'I'
          ? '[[I]] / You / We / They → do / don\'t'
          : pron === 'You'
            ? 'I / [[You]] / We / They → do / don\'t'
            : pron === 'We'
              ? 'I / You / [[We]] / They → do / don\'t'
              : pron === 'They'
                ? 'I / You / We / [[They]] → do / don\'t'
                : 'I / You / We / They → do / don\'t';
      return `כלל שאלה ושלילה ב-Present Simple: ${doPart} | ${doesPart} (ואחריו הפועל תמיד חוזר לצורת מקור בלי s!).`;
    }

    // Rule D: Present Progressive (-ing / Look! / now / right now)
    if (/\b(now|right now|look!|listen!|at the moment)\b/i.test(sLower) || ansLower.endsWith('ing')) {
      return `כלל Present Progressive (קורה ממש עכשיו): מילות רמז כמו [[Look! / now / right now]] דורשות [[am / is / are + V-ing]]!`;
    }

    // Rule E: Past Simple (yesterday / last / ago / didn't)
    if (/\b(yesterday|last|ago|didn't)\b/i.test(sLower)) {
      if (sLower.includes("didn't") || sLower.startsWith('did ')) {
        return `כלל הזהב בעבר (Past Simple): ברגע שיש [[did / didn't]] במשפט, הפועל אחריו תמיד חוזר לצורת המקור [[V1]] (בלי ed ובלי צורת עבר)!`;
      }
      return `כלל Past Simple (עבר): מילות רמז כמו [[yesterday / last / ago]] אומרות שהפעולה קרתה בעבר — לכן בוחרים בצורת [[V2]] (פועל + ed או פועל יוצא דופן).`;
    }

    // Rule F: Future (tomorrow / next / will)
    if (/\b(tomorrow|next week|next year|soon)\b/i.test(sLower) || ansLower.startsWith('will')) {
      return `כלל Future Simple (עתיד): מילות רמז כמו [[tomorrow / next]] דורשות [[will + V1]] (פועל בצורת מקור בלי שום תוספת).`;
    }

    // Rule G: Present Simple 3rd person singular (-s / -es)
    if (sentence.includes('___') && /\b(every|always|usually|often|sometimes|never)\b/i.test(sLower)) {
      const sRule =
        pron === 'He'
          ? '[[He]] / She / It → מוסיפים s/es לפועל'
          : pron === 'She'
            ? 'He / [[She]] / It → מוסיפים s/es לפועל'
            : pron === 'It'
              ? 'He / She / [[It]] → מוסיפים s/es לפועל'
              : 'He / She / It → מוסיפים s/es לפועל';
      return `כלל Present Simple (הרגל / שגרה): ${sRule} | עם I / You / We / They הפועל נשאר בצורת מקור!`;
    }

    // Rule H: Vocabulary Question (EN -> HE or HE -> EN)
    if (/[A-Za-z]/.test(ans)) {
      const firstLetter = ans.charAt(0).toUpperCase();
      const wordCount = ans.split(/\s+/).filter(Boolean).length;
      return wordCount > 1
        ? `טיפ לפיצוח: זהו ביטוי בן [[${wordCount} מילים]] באנגלית שמתחיל באות [[${firstLetter}]] — נסה לומר אותו בקול ולחבר לפירוש!`
        : `טיפ לפיצוח: המילה באנגלית מתחילה באות [[${firstLetter}]] (באורך [[${ans.length} אותיות]]) — נסה לפסול תשובות שבטוח לא מתאימות!`;
    }

    // English word asked -> Hebrew answer
    const quotedWord = quoteMatch?.[1]?.trim();
    if (quotedWord && /[A-Za-z]/.test(quotedWord)) {
      const firstHe = ans.charAt(0);
      return `טיפ לזיהוי: לחץ על 🔊 כדי לשמוע את [[${quotedWord}]] — הפירוש בעברית מתחיל באות [[${firstHe}]]! נסה לפסול 2 תשובות שבטוח לא קשורות.`;
    }

    return `קרא שוב את המשפט לאט, חפש מילת זמן או נושא ([[I / He / She / It / We / They]]) ופסול קודם 2 תשובות לא הגיוניות.`;
  }

  if (subject === 'math') {
    if (p.includes('×') || p.includes('*')) {
      return `טיפ כפל מהיר: אם המספר גדול, פרק אותו ל-[[עשרות + אחדות]] (למשל 14×6 = [[10×6]] + [[4×6]]) וחבר!`;
    }
    if (p.includes('÷') || p.includes('/')) {
      return `טיפ חילוק: חילוק הוא ההפך מכפל — שאל את עצמך [[איזה מספר × המחלק]] נותן את המספר הראשון?`;
    }
    if (p.includes('%')) {
      return `כלל אחוזים: [[10%]] = לחלק ב-10 | [[50%]] = חצי | [[25%]] = רבע. חשב קודם 10% והכפל!`;
    }
    if (p.includes('x') || p.includes('X')) {
      return `כלל משוואות: כדי לבודד את [[x]], מעבירים מספרים לצד השני של ה-=[[=]] עם [[סימן הפוך]] (+ הופך ל-, × הופך ל-÷).`;
    }
    return `טיפ מתמטי: עגל בראש כדי להעריך בערך את הגודל של התוצאה, וכך תפסול מיד תשובות רחוקות!`;
  }

  // Hebrew language / grammar
  return `כלל בלשון: קרא את המילה בקול, מצא את [[השורש]] (3 אותיות היסוד) או את הזמן ([[עבר / הווה / עתיד]]) לפני שאתה בוחר!`;
}

// ---------------------------------------------------------------------------
// Roblox-Grade Tiered Exam Vocab Milestone Chests (50% / 80% / 100%)
// Single Source of Truth for Vocab Bank, Word Match, Spelling & Adventure World
// ---------------------------------------------------------------------------
export interface ExamMilestoneTierDef {
  percent: 50 | 80 | 100;
  id: 'bronze_50' | 'silver_80' | 'gold_100';
  emoji: string;
  title: string;
  xpReward: number;
  coinsReward: number;
  accentColor: string;
  bgGradient: string;
}

export const EXAM_MILESTONE_TIERS: ExamMilestoneTierDef[] = [
  {
    percent: 50,
    id: 'bronze_50',
    emoji: '🥉',
    title: 'תיבת ארד (50%)',
    xpReward: 100,
    coinsReward: 400,
    accentColor: '#d97706',
    bgGradient: 'linear-gradient(135deg, #fef3c7, #fde68a)',
  },
  {
    percent: 80,
    id: 'silver_80',
    emoji: '🥈',
    title: 'תיבת כסף (80%)',
    xpReward: 200,
    coinsReward: 900,
    accentColor: '#0284c7',
    bgGradient: 'linear-gradient(135deg, #e0f2fe, #bae6fd)',
  },
  {
    percent: 100,
    id: 'gold_100',
    emoji: '🏆',
    title: 'תיבת זהב אגדית (100%)',
    xpReward: 350,
    coinsReward: 2000,
    accentColor: '#ca8a04',
    bgGradient: 'linear-gradient(135deg, #fef08a, #facc15)',
  },
];

export interface ExamMilestoneState {
  tier: ExamMilestoneTierDef;
  milestoneKey: string;
  status: 'locked' | 'claimable' | 'claimed';
}

export interface ExamMilestoneEvaluation {
  examKey: string;
  examTitle: string;
  masteryPercent: number;
  masteredCount: number;
  totalWords: number;
  tiers: ExamMilestoneState[];
  claimableCount: number;
  nextLockedTier: ExamMilestoneTierDef | null;
}

export function evaluateExamMilestones(
  group: ExamVocabGroup | null | undefined,
  claimedKeys?: string[]
): ExamMilestoneEvaluation | null {
  if (!group || group.words.length < 4) return null;
  const claimedSet = new Set(Array.isArray(claimedKeys) ? claimedKeys : []);
  const tiers: ExamMilestoneState[] = EXAM_MILESTONE_TIERS.map((tier) => {
    const milestoneKey = `${group.key}::${tier.percent}`;
    const isClaimed = claimedSet.has(milestoneKey);
    const isReached = group.masteryPercent >= tier.percent;
    const status: ExamMilestoneState['status'] = isClaimed
      ? 'claimed'
      : isReached
        ? 'claimable'
        : 'locked';
    return { tier, milestoneKey, status };
  });
  const claimableCount = tiers.filter((t) => t.status === 'claimable').length;
  const nextLockedTier = tiers.find((t) => t.status === 'locked')?.tier || null;
  return {
    examKey: group.key,
    examTitle: group.examTitle,
    masteryPercent: group.masteryPercent,
    masteredCount: group.masteredCount,
    totalWords: group.words.length,
    tiers,
    claimableCount,
    nextLockedTier,
  };
}
