'use client';

/**
 * Decoupled Service for Space Calendar-Only Guests (`space_calendar_guests/{spaceId}`).
 *
 * Security & Isolation Architecture (Rule 16):
 * - External partners invited to a Space's calendar are NEVER added to `spaces/{spaceId}.members`.
 * - Therefore they NEVER see the Space, its Vault folders, Documents, FileShare, or Finance Ledgers.
 * - They ONLY see that Space's calendar inside `/calendar`, and all financial / `spaceMembersOnly`
 *   events are automatically stripped before rendering.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface SpaceCalendarGuest {
  id: string;
  name: string;
  phone?: string;
  joinedAt: string;
}

export interface SpaceCalendarGuestDoc {
  spaceId: string;
  spaceTitle: string;
  spaceIcon?: string;
  ownerId: string;
  inviteCode: string;
  guestIds: string[];
  guests: SpaceCalendarGuest[];
  updatedAt: string;
}

function sanitize<T>(data: T): T {
  if (data === null || data === undefined) return data;
  if (Array.isArray(data)) {
    return data.filter((item) => item !== undefined).map((item) => sanitize(item)) as unknown as T;
  }
  if (typeof data === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(data as Record<string, any>)) {
      if (v !== undefined) out[k] = sanitize(v);
    }
    return out as T;
  }
  return data;
}

/**
 * Subscribes to all Space Calendars where the current user is an external Calendar-Only Guest.
 */
export function subscribeGuestSpaceCalendars(
  userId: string,
  onUpdate: (docs: SpaceCalendarGuestDoc[]) => void
): () => void {
  if (!userId) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'space_calendar_guests'),
    where('guestIds', 'array-contains', userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: SpaceCalendarGuestDoc[] = [];
      snap.forEach((d) => {
        list.push({ ...(d.data() as SpaceCalendarGuestDoc), spaceId: d.id });
      });
      onUpdate(list);
    },
    (err) => {
      console.warn('[SpaceCalendarGuests] guest subscription warning:', err);
      onUpdate([]);
    }
  );
}

/**
 * Subscribes to the Calendar-Only Guest doc for a specific Space (used by Space members/owners).
 */
export function subscribeSpaceCalendarGuestDoc(
  spaceId: string,
  onUpdate: (docData: SpaceCalendarGuestDoc | null) => void
): () => void {
  if (!spaceId) {
    onUpdate(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'space_calendar_guests', spaceId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate({ ...(snap.data() as SpaceCalendarGuestDoc), spaceId: snap.id });
    },
    () => onUpdate(null)
  );
}

/**
 * Ensures a `space_calendar_guests/{spaceId}` record with an `inviteCode` exists and returns it.
 */
export async function ensureSpaceCalendarInviteCode(
  space: { id: string; title?: string; icon?: string; creatorId?: string },
  actorId: string
): Promise<string> {
  const ref = doc(db, 'space_calendar_guests', space.id);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const existing = snap.data() as SpaceCalendarGuestDoc;
    if (existing.inviteCode) return existing.inviteCode;
  }
  const inviteCode = `sc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const payload: SpaceCalendarGuestDoc = {
    spaceId: space.id,
    spaceTitle: space.title || 'יומן מרחב',
    ...(space.icon ? { spaceIcon: space.icon } : {}),
    ownerId: space.creatorId || actorId,
    inviteCode,
    guestIds: [],
    guests: [],
    updatedAt: now,
  };
  await setDoc(ref, sanitize(payload), { merge: true });
  return inviteCode;
}

/**
 * 1-Tap Direct Add of a known contact as a Calendar-Only Guest (NO access to Space/Vault/Finance!).
 */
export async function addDirectSpaceCalendarGuest(
  space: { id: string; title?: string; icon?: string; creatorId?: string },
  actorId: string,
  partner: { id: string; name: string; phone?: string }
): Promise<boolean> {
  if (!space.id || !partner.id) return false;
  const ref = doc(db, 'space_calendar_guests', space.id);
  const snap = await getDoc(ref);
  const now = new Date().toISOString();

  if (!snap.exists()) {
    const inviteCode = `sc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const payload: SpaceCalendarGuestDoc = {
      spaceId: space.id,
      spaceTitle: space.title || 'יומן מרחב',
      ...(space.icon ? { spaceIcon: space.icon } : {}),
      ownerId: space.creatorId || actorId,
      inviteCode,
      guestIds: [partner.id],
      guests: [
        {
          id: partner.id,
          name: partner.name || 'שותף יומן',
          ...(partner.phone ? { phone: partner.phone } : {}),
          joinedAt: now,
        },
      ],
      updatedAt: now,
    };
    await setDoc(ref, sanitize(payload));
    return true;
  }

  const data = snap.data() as SpaceCalendarGuestDoc;
  const guestIds = Array.isArray(data.guestIds) ? [...data.guestIds] : [];
  const guests = Array.isArray(data.guests) ? [...data.guests] : [];
  if (guestIds.includes(partner.id)) return true;

  guestIds.push(partner.id);
  guests.push({
    id: partner.id,
    name: partner.name || 'שותף יומן',
    ...(partner.phone ? { phone: partner.phone } : {}),
    joinedAt: now,
  });

  await updateDoc(
    ref,
    sanitize({
      spaceTitle: space.title || data.spaceTitle || 'יומן מרחב',
      ...(space.icon ? { spaceIcon: space.icon } : {}),
      guestIds,
      guests,
      updatedAt: now,
    })
  );
  return true;
}

/**
 * Joins a user as a Calendar-Only Guest via `/calendar?joinSpaceCal=<inviteCode>`.
 */
export async function joinSpaceCalendarByInviteCode(
  inviteCode: string,
  joiner: { id: string; name: string; phone?: string }
): Promise<{ joined: boolean; spaceId?: string; spaceTitle?: string }> {
  if (!inviteCode || !joiner.id) return { joined: false };
  try {
    const q = query(
      collection(db, 'space_calendar_guests'),
      where('inviteCode', '==', inviteCode)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { joined: false };

    const d = snap.docs[0];
    const data = d.data() as SpaceCalendarGuestDoc;
    const guestIds = Array.isArray(data.guestIds) ? [...data.guestIds] : [];
    const guests = Array.isArray(data.guests) ? [...data.guests] : [];

    if (!guestIds.includes(joiner.id)) {
      guestIds.push(joiner.id);
      guests.push({
        id: joiner.id,
        name: joiner.name || 'שותף יומן',
        ...(joiner.phone ? { phone: joiner.phone } : {}),
        joinedAt: new Date().toISOString(),
      });
      await updateDoc(
        doc(db, 'space_calendar_guests', d.id),
        sanitize({
          guestIds,
          guests,
          updatedAt: new Date().toISOString(),
        })
      );
    }

    return { joined: true, spaceId: d.id, spaceTitle: data.spaceTitle };
  } catch (err) {
    console.warn('[SpaceCalendarGuests] join error:', err);
    return { joined: false };
  }
}

/**
 * Removes a Calendar-Only Guest (either by Space member/owner OR guest leaving via 🚪 עזוב יומן).
 */
export async function removeSpaceCalendarGuest(
  spaceId: string,
  guestId: string
): Promise<void> {
  if (!spaceId || !guestId) return;
  const ref = doc(db, 'space_calendar_guests', spaceId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const data = snap.data() as SpaceCalendarGuestDoc;
  const nextIds = (data.guestIds || []).filter((id) => id !== guestId);
  const nextGuests = (data.guests || []).filter((g) => g.id !== guestId);
  await updateDoc(
    ref,
    sanitize({
      guestIds: nextIds,
      guests: nextGuests,
      updatedAt: new Date().toISOString(),
    })
  );
}
