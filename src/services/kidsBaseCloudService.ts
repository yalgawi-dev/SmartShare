'use client';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { LocalPetEvolutionState } from '@/utils/kidsPetEvolutionEngine';
import type { KidsGradeBand } from '@/utils/kidsStudyEngine';

const KIDS_BASES_COLLECTION = 'kids_bases';

/**
 * Organizational hierarchy attached to a player's Cloud Base so
 * Inter-Class, Inter-Grade (שכבה), and Inter-School Tournaments
 * can query & match participants cleanly with zero schema migration!
 */
export interface KidsBaseOrgRef {
  schoolKey?: string;
  schoolName?: string;
  city?: string;
  gradeLevel?: string; // e.g. 'ה׳', 'ו׳', 'ז׳'
  gradeBand?: KidsGradeBand;
  classId?: string;
  className?: string; // e.g. 'ה׳2'
}

export interface KidsBaseTournamentStats {
  seasonXp: number;
  verifiedCorrectCount: number;
  duelWins: number;
  petCount: number;
}

export interface KidsCloudBaseDoc {
  uid: string;
  displayName: string;
  baseName: string;
  isLocked: boolean;
  floor3Unlocked: boolean;
  /** Firestore map keys are stringified station indices ("0".."17") -> petId */
  slotPets: Record<string, string>;
  ownedPetIds: string[];
  equippedPetId: string;
  activeHeroId: string;
  evolution: LocalPetEvolutionState;
  friendUids: string[];
  orgRef?: KidsBaseOrgRef;
  tournamentStats?: KidsBaseTournamentStats;
  updatedAtMs: number;
}

/** Future-proof Tournament Scope definitions (Class vs Class, Grade vs Grade, School vs School) */
export type KidsTournamentScope = 'class_vs_class' | 'grade_vs_grade' | 'school_vs_school';

export interface KidsTournamentMatchup {
  id: string;
  scope: KidsTournamentScope;
  title: string;
  subjectFilter: string;
  hostOrg: KidsBaseOrgRef;
  challengerOrg: KidsBaseOrgRef;
  status: 'invited' | 'active' | 'finished';
  startsAtMs: number;
  endsAtMs: number;
}

export function numericSlotMapToCloud(slots: Record<number, string>): Record<string, string> {
  const out: Record<string, string> = {};
  Object.entries(slots).forEach(([k, v]) => {
    if (v) out[String(k)] = v;
  });
  return out;
}

export function cloudSlotMapToNumeric(slots?: Record<string, string>): Record<number, string> {
  const out: Record<number, string> = {};
  if (!slots) return out;
  Object.entries(slots).forEach(([k, v]) => {
    const idx = Number(k);
    if (Number.isFinite(idx) && v) out[idx] = v;
  });
  return out;
}

/**
 * Loads the player's authoritative Cloud Base from Firestore (`kids_bases/{uid}`).
 * If no cloud document exists yet, automatically migrates the player's existing local snapshot
 * so zero progress (pets, growth, treats, mutations, Floor 3, Base name) is ever lost!
 */
export async function loadOrMigrateKidsCloudBase(
  uid: string,
  localFallback: Omit<KidsCloudBaseDoc, 'uid' | 'updatedAtMs'>
): Promise<KidsCloudBaseDoc | null> {
  if (!uid) return null;
  try {
    const ref = doc(db, KIDS_BASES_COLLECTION, uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as KidsCloudBaseDoc;
    }
    const migrated: KidsCloudBaseDoc = {
      uid,
      ...localFallback,
      updatedAtMs: Date.now(),
    };
    await setDoc(ref, migrated, { merge: true });
    return migrated;
  } catch (err) {
    console.warn('[kidsBaseCloudService] Cloud base load/migrate fallback to local:', err);
    return null;
  }
}

/**
 * Saves any Base / Evolution / Pet Placement update to Firestore (`kids_bases/{uid}`).
 * Non-blocking and safe: never freezes the 3D scene if offline.
 */
export async function saveKidsCloudBasePatch(
  uid: string,
  patch: Partial<Omit<KidsCloudBaseDoc, 'uid'>>
): Promise<void> {
  if (!uid) return;
  try {
    const ref = doc(db, KIDS_BASES_COLLECTION, uid);
    await setDoc(
      ref,
      {
        uid,
        ...patch,
        updatedAtMs: Date.now(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[kidsBaseCloudService] Cloud base save failed (local cache preserved):', err);
  }
}

/**
 * Fetches live real players' Bases from Firestore to populate the Neighborhood Street!
 * Returns up to `maxCount` real players (excluding `excludeUid`), ordered by most recently active.
 */
export async function fetchLiveNeighborBases(
  excludeUid?: string,
  maxCount = 5
): Promise<KidsCloudBaseDoc[]> {
  try {
    const q = query(
      collection(db, KIDS_BASES_COLLECTION),
      orderBy('updatedAtMs', 'desc'),
      limit(maxCount + 3)
    );
    const snap = await getDocs(q);
    const results: KidsCloudBaseDoc[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as KidsCloudBaseDoc;
      if (data && data.uid && data.uid !== excludeUid && results.length < maxCount) {
        results.push(data);
      }
    });
    return results;
  } catch (err) {
    console.warn('[kidsBaseCloudService] Neighbor bases fetch skipped:', err);
    return [];
  }
}
