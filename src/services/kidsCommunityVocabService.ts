'use client';

import {
  collection,
  doc,
  getDocs,
  increment,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { KidsGradeBand } from '@/utils/kidsStudyEngine';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';

export interface CommunityVocabEntry {
  en: string;
  he: string;
  gradeBand: KidsGradeBand;
}

const COMMUNITY_VOCAB_COLLECTION = 'kids_community_vocab';
const CACHE_TTL_MS = 10 * 60 * 1000;

const gradeCache = new Map<KidsGradeBand, { fetchedAt: number; words: Array<{ en: string; he: string }> }>();

function makeVocabDocId(gradeBand: KidsGradeBand, en: string): string {
  const slug = en
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `${gradeBand}__${slug}`;
}

/**
 * Deduplicates English vocabulary pairs case-insensitively (`en.toLowerCase()`).
 * Preserves examDate / examTitle / examEventId / addedAt metadata and enriches existing
 * unscheduled words if re-scanned from a dated exam event (Rule 2, 4).
 */
export function deduplicateVocabPairs(
  existing: KidsCustomVocabItem[],
  incoming: KidsCustomVocabItem[]
): {
  merged: KidsCustomVocabItem[];
  added: KidsCustomVocabItem[];
  skippedDuplicates: number;
} {
  const seen = new Map<string, KidsCustomVocabItem>();
  for (const item of existing || []) {
    const en = String(item?.en || '').trim();
    const he = String(item?.he || '').trim();
    if (!en || !he) continue;
    seen.set(en.toLowerCase(), {
      en,
      he,
      ...(item.examDate ? { examDate: item.examDate } : {}),
      ...(item.examTitle ? { examTitle: item.examTitle } : {}),
      ...(item.examEventId ? { examEventId: item.examEventId } : {}),
      ...(item.addedAt ? { addedAt: item.addedAt } : {}),
    });
  }

  const added: KidsCustomVocabItem[] = [];
  let skippedDuplicates = 0;

  for (const item of incoming || []) {
    const en = String(item?.en || '').trim();
    const he = String(item?.he || '').trim();
    if (!en || !he) continue;
    const key = en.toLowerCase();
    const prev = seen.get(key);
    if (prev) {
      // Enrich existing word with exam metadata if it didn't have one yet (e.g. legacy scan -> dated exam!)
      if (!prev.examDate && item.examDate) {
        seen.set(key, {
          ...prev,
          examDate: item.examDate,
          ...(item.examTitle ? { examTitle: item.examTitle } : {}),
          ...(item.examEventId ? { examEventId: item.examEventId } : {}),
        });
      }
      skippedDuplicates++;
      continue;
    }
    const clean: KidsCustomVocabItem = {
      en,
      he,
      ...(item.examDate ? { examDate: item.examDate } : {}),
      ...(item.examTitle ? { examTitle: item.examTitle } : {}),
      ...(item.examEventId ? { examEventId: item.examEventId } : {}),
      addedAt: item.addedAt || new Date().toISOString(),
    };
    seen.set(key, clean);
    added.push(clean);
  }

  return {
    merged: Array.from(seen.values()),
    added,
    skippedDuplicates,
  };
}

/**
 * Contributes unique parent-scanned English words into the global grade-classified
 * `kids_community_vocab` Firestore collection so the shared vocabulary bank grows organically
 * for all kids in the same grade band with ZERO duplicates (deterministic doc IDs!).
 */
export async function contributeWordsToCommunityBank(
  gradeBand: KidsGradeBand,
  pairs: Array<{ en: string; he: string }>,
  contributorUserId?: string
): Promise<number> {
  if (!Array.isArray(pairs) || pairs.length === 0) return 0;
  let savedCount = 0;
  const nowIso = new Date().toISOString();

  await Promise.all(
    pairs.slice(0, 60).map(async (p) => {
      const en = String(p?.en || '').trim();
      const he = String(p?.he || '').trim();
      if (!en || !he || !/[A-Za-z]{2,}/.test(en)) return;
      const docId = makeVocabDocId(gradeBand, en);
      if (!docId || docId.endsWith('__')) return;
      try {
        await setDoc(
          doc(db, COMMUNITY_VOCAB_COLLECTION, docId),
          {
            en,
            he,
            enLower: en.toLowerCase(),
            gradeBand,
            usageCount: increment(1),
            updatedAt: nowIso,
            ...(contributorUserId ? { lastContributorId: contributorUserId } : {}),
          },
          { merge: true }
        );
        savedCount++;
      } catch (err) {
        console.warn('[CommunityVocab] save warning:', err);
      }
    })
  );

  // Invalidate local grade cache so newly contributed words are immediately available
  gradeCache.delete(gradeBand);
  return savedCount;
}

/**
 * Fetches community-contributed English vocabulary for a specific grade band (cached 10 min).
 */
export async function fetchCommunityVocabForGrade(
  gradeBand: KidsGradeBand
): Promise<Array<{ en: string; he: string }>> {
  const cached = gradeCache.get(gradeBand);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.words;
  }
  try {
    const q = query(
      collection(db, COMMUNITY_VOCAB_COLLECTION),
      where('gradeBand', '==', gradeBand),
      limit(200)
    );
    const snap = await getDocs(q);
    const words: Array<{ en: string; he: string }> = [];
    const seen = new Set<string>();
    snap.docs.forEach((d) => {
      const data = d.data() as any;
      const en = String(data?.en || '').trim();
      const he = String(data?.he || '').trim();
      if (en && he && !seen.has(en.toLowerCase())) {
        seen.add(en.toLowerCase());
        words.push({ en, he });
      }
    });
    gradeCache.set(gradeBand, { fetchedAt: Date.now(), words });
    return words;
  } catch (err) {
    console.warn('[CommunityVocab] fetch warning:', err);
    return cached?.words || [];
  }
}

export interface CommunityExamTemplate {
  id: string;
  title: string;
  gradeBand: KidsGradeBand;
  words: Array<{ en: string; he: string }>;
  wordCount: number;
  updatedAt: string;
}

const COMMUNITY_EXAMS_COLLECTION = 'kids_community_exams';
const examTemplateCache = new Map<KidsGradeBand, { fetchedAt: number; exams: CommunityExamTemplate[] }>();

/**
 * Publishes an anonymized whole-exam template to the shared Community Exam Library
 * (zero personal data / student names — App Store & Google Play compliant, Rule 22).
 */
export async function publishCommunityExamTemplate(params: {
  title: string;
  gradeBand: KidsGradeBand;
  words: Array<{ en: string; he: string }>;
}): Promise<void> {
  const cleanWords = (params.words || [])
    .map((w) => ({ en: String(w.en || '').trim(), he: String(w.he || '').trim() }))
    .filter((w) => w.en && w.he)
    .slice(0, 60);
  if (cleanWords.length < 3) return;
  const safeTitle = (params.title || 'הכתבה באנגלית').trim().slice(0, 80);
  const slug = safeTitle
    .toLowerCase()
    .replace(/[^a-z0-9\u0590-\u05ff]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const docId = `${params.gradeBand}__${slug || 'exam'}__${cleanWords.length}`;
  try {
    await setDoc(
      doc(db, COMMUNITY_EXAMS_COLLECTION, docId),
      {
        title: safeTitle,
        gradeBand: params.gradeBand,
        words: cleanWords,
        wordCount: cleanWords.length,
        usesCount: increment(1),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    examTemplateCache.delete(params.gradeBand);
  } catch (err) {
    console.warn('[CommunityExams] publish warning:', err);
  }
}

/**
 * Fetches anonymized shared whole-exam templates by grade band (cached 10 min).
 */
export async function fetchCommunityExamTemplates(
  gradeBand: KidsGradeBand
): Promise<CommunityExamTemplate[]> {
  const cached = examTemplateCache.get(gradeBand);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.exams;
  }
  try {
    const q = query(
      collection(db, COMMUNITY_EXAMS_COLLECTION),
      where('gradeBand', '==', gradeBand),
      limit(40)
    );
    const snap = await getDocs(q);
    const exams: CommunityExamTemplate[] = [];
    snap.docs.forEach((d) => {
      const data = d.data() as any;
      const words = Array.isArray(data?.words)
        ? data.words
            .map((w: any) => ({ en: String(w?.en || '').trim(), he: String(w?.he || '').trim() }))
            .filter((w: any) => w.en && w.he)
        : [];
      if (words.length >= 2) {
        exams.push({
          id: d.id,
          title: String(data?.title || 'הכתבה באנגלית'),
          gradeBand,
          words,
          wordCount: words.length,
          updatedAt: String(data?.updatedAt || ''),
        });
      }
    });
    exams.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    examTemplateCache.set(gradeBand, { fetchedAt: Date.now(), exams });
    return exams;
  } catch (err) {
    console.warn('[CommunityExams] fetch warning:', err);
    return cached?.exams || [];
  }
}
