'use client';

import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { getStudyWeekKey, KidsGradeBand } from '@/utils/kidsStudyEngine';

const COLLECTION_NAME = 'kids_leaderboard_profiles';

/**
 * Safe, anonymous Roblox-style Player Profile (ZERO PII — Rule 22 COPPA / Apple App Store / Google Play Families):
 * Never stores real full names, real photos, phone numbers, or emails.
 * Only stores a safe gamerTag, 3D Hero avatar ID, grade band, weekly league XP, and friend codes.
 */
export interface KidsLeaderboardProfile {
  uid: string;
  gamerTag: string;
  heroId: string;
  gradeBand: KidsGradeBand;
  weekKey: string;
  weeklyXp: number;
  allTimeXp: number;
  bestWordMatchScore: number;
  bestSpellingStreak: number;
  winsThisWeek: number;
  friendCode: string;
  friendUids: string[];
  /** Parental Gate: defaults to false until parent opts into the anonymous Global Weekly Top-10! */
  globalOptIn: boolean;
  /** Preset emoji cheers count (no free-text chat — App Store / Google Play safe!) */
  cheersCount: number;
  updatedAt: string;
}

const ADJECTIVES = [
  'Dragon',
  'Turbo',
  'Cyber',
  'Shadow',
  'Blaze',
  'Nova',
  'Hyper',
  'Pixel',
  'Sonic',
  'Storm',
  'Cosmic',
  'Golden',
];

const NOUNS = [
  'Ninja',
  'Fox',
  'Knight',
  'Falcon',
  'Tiger',
  'Wizard',
  'Hawk',
  'Spark',
  'Titan',
  'Comet',
  'Hero',
  'Ranger',
];

export const SAFE_GAMER_TAG_PRESETS: string[] = [
  'DragonFire',
  'CyberNinja',
  'TurboFox',
  'BlazeKnight',
  'CosmicHawk',
  'ShadowTiger',
  'PixelWizard',
  'StormTitan',
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function generateSafeGamerTag(uid: string): string {
  const h = hashString(uid || 'player');
  const adj = ADJECTIVES[h % ADJECTIVES.length];
  const noun = NOUNS[Math.floor(h / 13) % NOUNS.length];
  const num = 10 + (h % 89);
  return `${adj}${noun}_${num}`;
}

export function generateFriendCode(uid: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let h = hashString(`fc_${uid || 'player'}`);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[h % alphabet.length];
    h = Math.floor(h / 7) + (i + 1) * 31;
  }
  return code;
}

/**
 * Strips phone numbers, emails, URLs, and unsafe characters from gamerTag (Rule 22 privacy guard).
 */
export function sanitizeGamerTag(raw: string, fallbackUid: string): string {
  const cleaned = String(raw || '')
    .replace(/\S+@\S+\.\S+/g, '')
    .replace(/\d{6,}/g, '')
    .replace(/[^\u0590-\u05FFA-Za-z0-9_\- ]/g, '')
    .replace(/\s+/g, '_')
    .trim()
    .slice(0, 18);
  return cleaned.length >= 3 ? cleaned : generateSafeGamerTag(fallbackUid);
}

/**
 * Ensures the player has a leaderboard profile and auto-resets weekly stats every Sunday (Duolingo/Roblox Weekly League!).
 */
export async function ensureKidsLeaderboardProfile(
  uid: string,
  defaults: {
    gradeBand?: KidsGradeBand;
    heroId?: string;
    globalOptIn?: boolean;
  } = {}
): Promise<KidsLeaderboardProfile> {
  const currentWeek = getStudyWeekKey();
  const ref = doc(db, COLLECTION_NAME, uid);
  const snap = await getDoc(ref);

  if (snap.exists()) {
    const data = snap.data() as Partial<KidsLeaderboardProfile>;
    const needsWeekReset = data.weekKey !== currentWeek;
    const merged: KidsLeaderboardProfile = {
      uid,
      gamerTag: data.gamerTag || generateSafeGamerTag(uid),
      heroId: defaults.heroId || data.heroId || 'cyber_ninja',
      gradeBand: defaults.gradeBand || data.gradeBand || 'g5_6',
      weekKey: currentWeek,
      weeklyXp: needsWeekReset ? 0 : Number(data.weeklyXp || 0),
      allTimeXp: Number(data.allTimeXp || 0),
      bestWordMatchScore: Number(data.bestWordMatchScore || 0),
      bestSpellingStreak: Number(data.bestSpellingStreak || 0),
      winsThisWeek: needsWeekReset ? 0 : Number(data.winsThisWeek || 0),
      friendCode: data.friendCode || generateFriendCode(uid),
      friendUids: Array.isArray(data.friendUids) ? data.friendUids : [],
      globalOptIn:
        typeof defaults.globalOptIn === 'boolean'
          ? defaults.globalOptIn
          : Boolean(data.globalOptIn),
      cheersCount: Number(data.cheersCount || 0),
      updatedAt: new Date().toISOString(),
    };

    if (
      needsWeekReset ||
      (defaults.heroId && defaults.heroId !== data.heroId) ||
      (defaults.gradeBand && defaults.gradeBand !== data.gradeBand) ||
      (typeof defaults.globalOptIn === 'boolean' && defaults.globalOptIn !== data.globalOptIn)
    ) {
      await setDoc(ref, merged, { merge: true });
    }
    return merged;
  }

  const created: KidsLeaderboardProfile = {
    uid,
    gamerTag: generateSafeGamerTag(uid),
    heroId: defaults.heroId || 'cyber_ninja',
    gradeBand: defaults.gradeBand || 'g5_6',
    weekKey: currentWeek,
    weeklyXp: 0,
    allTimeXp: 0,
    bestWordMatchScore: 0,
    bestSpellingStreak: 0,
    winsThisWeek: 0,
    friendCode: generateFriendCode(uid),
    friendUids: [],
    globalOptIn: Boolean(defaults.globalOptIn),
    cheersCount: 0,
    updatedAt: new Date().toISOString(),
  };

  await setDoc(ref, created);
  return created;
}

/**
 * Syncs earned XP & records into the Weekly League profile with anti-cheat session cap (<= 120 XP per sync).
 */
export async function syncKidsLeaderboardStats(
  uid: string,
  params: {
    gradeBand: KidsGradeBand;
    heroId?: string;
    globalOptIn?: boolean;
    xpDelta: number;
    won?: boolean;
    wordMatchScore?: number;
    spellingStreak?: number;
  }
): Promise<void> {
  if (!uid) return;
  try {
    const profile = await ensureKidsLeaderboardProfile(uid, {
      gradeBand: params.gradeBand,
      heroId: params.heroId,
      globalOptIn: params.globalOptIn,
    });
    const safeXp = Math.max(0, Math.min(120, Math.round(Number(params.xpDelta) || 0)));
    const next: Partial<KidsLeaderboardProfile> = {
      weekKey: getStudyWeekKey(),
      gradeBand: params.gradeBand,
      heroId: params.heroId || profile.heroId,
      weeklyXp: profile.weeklyXp + safeXp,
      allTimeXp: profile.allTimeXp + safeXp,
      winsThisWeek: profile.winsThisWeek + (params.won ? 1 : 0),
      bestWordMatchScore: Math.max(
        profile.bestWordMatchScore,
        Math.min(5000, Math.round(Number(params.wordMatchScore || 0)))
      ),
      bestSpellingStreak: Math.max(
        profile.bestSpellingStreak,
        Math.min(100, Math.round(Number(params.spellingStreak || 0)))
      ),
      ...(typeof params.globalOptIn === 'boolean' ? { globalOptIn: params.globalOptIn } : {}),
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, COLLECTION_NAME, uid), next, { merge: true });
  } catch (err) {
    console.warn('[kidsLeaderboardService] syncKidsLeaderboardStats skipped:', err);
  }
}

export async function updateKidsLeaderboardProfile(
  uid: string,
  patch: { gamerTag?: string; globalOptIn?: boolean; heroId?: string }
): Promise<void> {
  if (!uid) return;
  const payload: Partial<KidsLeaderboardProfile> = {
    updatedAt: new Date().toISOString(),
  };
  if (typeof patch.gamerTag === 'string') {
    payload.gamerTag = sanitizeGamerTag(patch.gamerTag, uid);
  }
  if (typeof patch.globalOptIn === 'boolean') {
    payload.globalOptIn = patch.globalOptIn;
  }
  if (typeof patch.heroId === 'string') {
    payload.heroId = patch.heroId;
  }
  await setDoc(doc(db, COLLECTION_NAME, uid), payload, { merge: true });
}

/**
 * Fetches the Global Weekly Top-10 Champions for a specific gradeBand (only players with globalOptIn === true).
 * Uses the composite index `(gradeBand, globalOptIn, weekKey, weeklyXp DESC)` for O(10 reads) at 100k+ kids,
 * with an automatic graceful fallback to single-field query if the composite index is still building.
 */
export async function fetchWeeklyTop10Leaderboard(
  gradeBand: KidsGradeBand
): Promise<KidsLeaderboardProfile[]> {
  try {
    const currentWeek = getStudyWeekKey();

    // Primary O(10 reads) indexed query (scales to 1,000,000+ kids!)
    try {
      const indexedQ = query(
        collection(db, COLLECTION_NAME),
        where('gradeBand', '==', gradeBand),
        where('globalOptIn', '==', true),
        where('weekKey', '==', currentWeek),
        orderBy('weeklyXp', 'desc'),
        limit(10)
      );
      const indexedSnap = await getDocs(indexedQ);
      if (!indexedSnap.empty) {
        return indexedSnap.docs.map((docSnap) => {
          const d = docSnap.data() as KidsLeaderboardProfile;
          return {
            ...d,
            uid: d.uid || docSnap.id,
            weeklyXp: Number(d.weeklyXp || 0),
            winsThisWeek: Number(d.winsThisWeek || 0),
          };
        });
      }
    } catch {
      // Composite index may still be building — fall through cleanly to bounded fallback
    }

    const q = query(
      collection(db, COLLECTION_NAME),
      where('gradeBand', '==', gradeBand),
      limit(120)
    );
    const snap = await getDocs(q);
    const rows: KidsLeaderboardProfile[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as KidsLeaderboardProfile;
      if (!d || !d.globalOptIn) return;
      const effectiveWeeklyXp = d.weekKey === currentWeek ? Number(d.weeklyXp || 0) : 0;
      const effectiveWins = d.weekKey === currentWeek ? Number(d.winsThisWeek || 0) : 0;
      rows.push({
        ...d,
        uid: d.uid || docSnap.id,
        weeklyXp: effectiveWeeklyXp,
        winsThisWeek: effectiveWins,
      });
    });

    rows.sort((a, b) => {
      if (b.weeklyXp !== a.weeklyXp) return b.weeklyXp - a.weeklyXp;
      if (b.bestWordMatchScore !== a.bestWordMatchScore) return b.bestWordMatchScore - a.bestWordMatchScore;
      return b.allTimeXp - a.allTimeXp;
    });

    return rows.slice(0, 10);
  } catch (err) {
    console.warn('[kidsLeaderboardService] fetchWeeklyTop10Leaderboard error:', err);
    return [];
  }
}

/**
 * Connects two kids as Friends via a 6-char friend code for Head-to-Head Friends Leaderboard!
 */
export async function connectFriendByCode(
  myUid: string,
  rawCode: string
): Promise<{ ok: boolean; message: string; friend?: KidsLeaderboardProfile }> {
  const code = String(rawCode || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
  if (code.length < 5) {
    return { ok: false, message: 'אנא הזן קוד חבר תקין (6 תווים).' };
  }

  try {
    const q = query(collection(db, COLLECTION_NAME), where('friendCode', '==', code), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) {
      return { ok: false, message: `לא נמצא שחקן עם הקוד "${code}". בדוק שהחבר פתח את טבלת האלופים לפחות פעם אחת.` };
    }

    const friendDoc = snap.docs[0];
    const friendData = friendDoc.data() as KidsLeaderboardProfile;
    const friendUid = friendData.uid || friendDoc.id;

    if (friendUid === myUid) {
      return { ok: false, message: 'זה הקוד האישי שלך! שלח אותו לחבר כדי להתחרות מולו 😄' };
    }

    await Promise.all([
      setDoc(
        doc(db, COLLECTION_NAME, myUid),
        { friendUids: arrayUnion(friendUid), updatedAt: new Date().toISOString() },
        { merge: true }
      ),
      setDoc(
        doc(db, COLLECTION_NAME, friendUid),
        { friendUids: arrayUnion(myUid), updatedAt: new Date().toISOString() },
        { merge: true }
      ),
    ]);

    return {
      ok: true,
      message: `🎉 ${friendData.gamerTag} הצטרף לטבלת החברים שלך!`,
      friend: { ...friendData, uid: friendUid },
    };
  } catch {
    return { ok: false, message: 'שגיאת חיבור בעת הוספת החבר. נסה שוב.' };
  }
}

/**
 * Fetches the player + all connected friends sorted by Weekly XP for Friends League!
 */
export async function fetchFriendsLeaderboard(
  myProfile: KidsLeaderboardProfile
): Promise<KidsLeaderboardProfile[]> {
  const currentWeek = getStudyWeekKey();
  const ids = Array.from(new Set([myProfile.uid, ...(myProfile.friendUids || [])])).slice(0, 25);
  const profiles = await Promise.all(
    ids.map(async (id) => {
      if (id === myProfile.uid) return myProfile;
      try {
        const snap = await getDoc(doc(db, COLLECTION_NAME, id));
        if (!snap.exists()) return null;
        const d = snap.data() as KidsLeaderboardProfile;
        return {
          ...d,
          uid: d.uid || snap.id,
          weeklyXp: d.weekKey === currentWeek ? Number(d.weeklyXp || 0) : 0,
          winsThisWeek: d.weekKey === currentWeek ? Number(d.winsThisWeek || 0) : 0,
        };
      } catch {
        return null;
      }
    })
  );

  return profiles
    .filter((p): p is KidsLeaderboardProfile => Boolean(p))
    .sort((a, b) => {
      if (b.weeklyXp !== a.weeklyXp) return b.weeklyXp - a.weeklyXp;
      return b.bestWordMatchScore - a.bestWordMatchScore;
    });
}

/**
 * Sends a safe preset emoji cheer (🔥/👏/💪) with ZERO free-text chat (Rule 22 compliant!).
 */
export async function sendSafeEmojiCheer(targetUid: string): Promise<void> {
  if (!targetUid) return;
  try {
    await setDoc(
      doc(db, COLLECTION_NAME, targetUid),
      { cheersCount: increment(1) },
      { merge: true }
    );
  } catch {
    // non-fatal
  }
}

export interface RealGradeCohortStats {
  realStudentCount: number;
  minRequired: number;
  /** Non-null ONLY when realStudentCount >= minRequired (zero fake percentiles!) */
  realPercentileTopPct: number | null;
}

const MIN_REAL_COHORT_SIZE = 20;

/**
 * Fetches REAL anonymized cohort size & percentile for a gradeBand from Firestore (ZERO bots, ZERO fake estimates!).
 * Returns `realPercentileTopPct: null` whenever fewer than 20 real students exist in that grade band.
 */
export async function fetchRealGradeCohortStats(
  gradeBand: KidsGradeBand,
  myAllTimeXp: number
): Promise<RealGradeCohortStats> {
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('gradeBand', '==', gradeBand),
      limit(200)
    );
    const snap = await getDocs(q);
    const realProfiles = snap.docs
      .map((d) => ({ uid: d.id, ...(d.data() as KidsLeaderboardProfile) }))
      .filter((p) => p.uid && !p.uid.startsWith('bot_'));

    const realStudentCount = realProfiles.length;
    if (realStudentCount < MIN_REAL_COHORT_SIZE) {
      return {
        realStudentCount,
        minRequired: MIN_REAL_COHORT_SIZE,
        realPercentileTopPct: null,
      };
    }

    const strictlyHigher = realProfiles.filter((p) => Number(p.allTimeXp || 0) > myAllTimeXp).length;
    const topPct = Math.max(1, Math.min(99, Math.round(((strictlyHigher + 1) / realStudentCount) * 100)));
    return {
      realStudentCount,
      minRequired: MIN_REAL_COHORT_SIZE,
      realPercentileTopPct: topPct,
    };
  } catch {
    return {
      realStudentCount: 0,
      minRequired: MIN_REAL_COHORT_SIZE,
      realPercentileTopPct: null,
    };
  }
}
