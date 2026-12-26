'use client';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { triggerPushNotification } from '@/utils/notifications';
import type { KidsStudyQuestion } from '@/utils/kidsStudyEngine';

const DUELS_COLLECTION = 'kids_duel_challenges';
const ARENA_CHARGE_KEY = 'smartshare_kids_arena_charge_v1';

export interface FrozenDuelQuestion {
  id: string;
  subject: 'math' | 'english' | 'hebrew';
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  hint?: string;
}

export interface KidsDuelChallenge {
  id: string;
  shortCode: string;
  layerId: string;
  createdAt: string;
  targetType: 'parent' | 'friend';
  targetUid?: string | null;
  challengerUid: string;
  challengerName: string;
  challengerHeroId: string;
  challengerScore: number;
  challengerTimeSec: number;
  totalQuestions: number;
  questions: FrozenDuelQuestion[];
  status: 'waiting_opponent' | 'completed' | 'dismissed';
  opponentUid?: string;
  opponentName?: string;
  opponentHeroId?: string;
  opponentScore?: number;
  opponentTimeSec?: number;
  completedAt?: string;
  winnerUid?: string | 'tie';
}

function generateShortDuelCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/**
 * Shared Roblox Arena Charge Loop (Word Match -> Battle Arena Power-Up!):
 * Completing 5 pairs in Word Match charges a FREE Super Attack + Shield for the next Battle!
 */
export function grantArenaPowerupCharge(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ARENA_CHARGE_KEY, '1');
  } catch {
    // ignore
  }
}

export function hasArenaPowerupCharge(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ARENA_CHARGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function consumeArenaPowerupCharge(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const active = window.localStorage.getItem(ARENA_CHARGE_KEY) === '1';
    if (active) window.localStorage.removeItem(ARENA_CHARGE_KEY);
    return active;
  } catch {
    return false;
  }
}

/**
 * Creates a new 1v1 Duel Challenge after the challenger finishes their 5-question run.
 * If targeting a Parent, immediately fires a real-time Push Notification to the parent's phone!
 */
export async function createKidsDuelChallenge(params: {
  layerId: string;
  targetType: 'parent' | 'friend';
  targetUid?: string | null;
  challengerUid: string;
  challengerName: string;
  challengerHeroId: string;
  challengerScore: number;
  challengerTimeSec: number;
  questions: KidsStudyQuestion[];
}): Promise<KidsDuelChallenge> {
  const shortCode = generateShortDuelCode();
  const id = `duel_${Date.now()}_${shortCode}`;
  const frozen: FrozenDuelQuestion[] = params.questions.slice(0, 5).map((q, idx) => ({
    id: q.id || `q_${idx}`,
    subject: q.subject,
    prompt: q.prompt,
    options: q.options,
    correctIndex: q.correctIndex,
    explanation: q.explanation || '',
    hint: q.hint || '',
  }));

  const challenge: KidsDuelChallenge = {
    id,
    shortCode,
    layerId: params.layerId,
    createdAt: new Date().toISOString(),
    targetType: params.targetType,
    targetUid: params.targetUid || null,
    challengerUid: params.challengerUid,
    challengerName: params.challengerName || 'אלוף',
    challengerHeroId: params.challengerHeroId || 'cyber_ninja',
    challengerScore: params.challengerScore,
    challengerTimeSec: Math.max(1, Math.round(params.challengerTimeSec)),
    totalQuestions: frozen.length,
    questions: frozen,
    status: 'waiting_opponent',
  };

  await setDoc(doc(db, DUELS_COLLECTION, id), challenge);

  // Fire direct real-time Push Notification to the Parent!
  if (params.targetType === 'parent' && params.targetUid && params.targetUid !== params.challengerUid) {
    void triggerPushNotification(
      [params.targetUid],
      `⚔️ ${challenge.challengerName} הזמין אותך לקרב 1v1!`,
      `הוא פגע ב-${challenge.challengerScore}/${challenge.totalQuestions} (${challenge.challengerTimeSec} שנ׳) — חושב שתצליח לנצח אותו? 🏆`,
      { url: `/calendar?duel=${encodeURIComponent(id)}` }
    );
  }

  return challenge;
}

/**
 * Fetches a Duel Challenge by either its full Firestore ID or its 6-character Friend Code.
 */
export async function fetchKidsDuelByIdOrCode(idOrCode: string): Promise<KidsDuelChallenge | null> {
  const clean = String(idOrCode || '').trim();
  if (!clean) return null;

  try {
    // 1. Direct ID lookup
    const directSnap = await getDoc(doc(db, DUELS_COLLECTION, clean));
    if (directSnap.exists()) {
      return { id: directSnap.id, ...directSnap.data() } as KidsDuelChallenge;
    }

    // 2. 6-char shortCode lookup
    const code = clean.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length >= 5) {
      const q = query(collection(db, DUELS_COLLECTION), where('shortCode', '==', code), limit(1));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const d = snap.docs[0];
        return { id: d.id, ...d.data() } as KidsDuelChallenge;
      }
    }
  } catch (err) {
    console.warn('[kidsDuelService] fetchKidsDuelByIdOrCode warning:', err);
  }
  return null;
}

/**
 * Records the opponent's (Parent or Friend) run, computes the winner, and sends a Push Notification back!
 */
export async function submitOpponentDuelResult(
  duel: KidsDuelChallenge,
  opponent: {
    uid: string;
    name: string;
    heroId: string;
    score: number;
    timeSec: number;
  }
): Promise<KidsDuelChallenge> {
  const oppTime = Math.max(1, Math.round(opponent.timeSec));
  let winnerUid: string | 'tie' = 'tie';
  if (opponent.score > duel.challengerScore) {
    winnerUid = opponent.uid;
  } else if (opponent.score < duel.challengerScore) {
    winnerUid = duel.challengerUid;
  } else if (oppTime < duel.challengerTimeSec) {
    winnerUid = opponent.uid;
  } else if (oppTime > duel.challengerTimeSec) {
    winnerUid = duel.challengerUid;
  }

  const patch = {
    status: 'completed' as const,
    opponentUid: opponent.uid,
    opponentName: opponent.name || 'מתחרה',
    opponentHeroId: opponent.heroId || 'royal_king',
    opponentScore: opponent.score,
    opponentTimeSec: oppTime,
    completedAt: new Date().toISOString(),
    winnerUid,
  };

  await updateDoc(doc(db, DUELS_COLLECTION, duel.id), patch);

  // Also clear any older duplicate waiting duels from the same challenger to this opponent
  // so finishing the latest challenge immediately clears the banner cleanly!
  try {
    const staleQ = query(
      collection(db, DUELS_COLLECTION),
      where('targetUid', '==', opponent.uid),
      where('status', '==', 'waiting_opponent'),
      limit(10)
    );
    const staleSnap = await getDocs(staleQ);
    await Promise.all(
      staleSnap.docs
        .filter((d) => d.id !== duel.id && d.data()?.challengerUid === duel.challengerUid)
        .map((d) => updateDoc(doc(db, DUELS_COLLECTION, d.id), { status: 'dismissed' }))
    );
  } catch {
    // non-fatal
  }

  const updated: KidsDuelChallenge = { ...duel, ...patch };

  // Notify challenger via real-time Push!
  if (duel.challengerUid && duel.challengerUid !== opponent.uid) {
    const winMsg =
      winnerUid === duel.challengerUid
        ? `🏆 ניצחת את ${patch.opponentName} (${duel.challengerScore} מול ${opponent.score})!`
        : winnerUid === 'tie'
          ? `🤝 תיקו צמוד מול ${patch.opponentName} (${opponent.score}/${duel.totalQuestions})!`
          : `🔥 ${patch.opponentName} סיים עם ${opponent.score}/${duel.totalQuestions} — לחץ לגומלין!`;

    void triggerPushNotification(
      [duel.challengerUid],
      `⚔️ תוצאת הקרב מול ${patch.opponentName}!`,
      winMsg,
      { url: `/calendar?duel=${encodeURIComponent(duel.id)}` }
    );
  }

  return updated;
}

export async function dismissKidsDuelChallenge(duelId: string): Promise<void> {
  if (!duelId) return;
  try {
    await updateDoc(doc(db, DUELS_COLLECTION, duelId), { status: 'dismissed' });
  } catch (err) {
    console.warn('[kidsDuelService] dismissKidsDuelChallenge warning:', err);
  }
}

/**
 * Subscribes to active/pending incoming 1v1 duels targeting this user (e.g. Parent invited by Kid!).
 */
export function subscribeIncomingDuelsForUser(
  uid: string,
  onUpdate: (duels: KidsDuelChallenge[]) => void
): Unsubscribe {
  if (!uid) return () => {};
  const q = query(
    collection(db, DUELS_COLLECTION),
    where('targetUid', '==', uid),
    where('status', '==', 'waiting_opponent'),
    limit(5)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as KidsDuelChallenge))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(list);
    },
    () => {
      // Graceful silence if index is building or offline
    }
  );
}
