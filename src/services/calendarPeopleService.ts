'use client';

import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { CalendarChild, CalendarPersonProfile } from '@/types/calendar';
import { resolveChildAvatar } from '@/utils/calendarCustodyEngine';

function peopleCol(userId: string) {
  return collection(db, 'users', userId, 'calendarPeople');
}

function personDoc(userId: string, personId: string) {
  return doc(db, 'users', userId, 'calendarPeople', personId);
}

/** Subscribes to the logged-in user's PRIVATE cross-calendar People Directory (`users/{uid}/calendarPeople`). */
export function subscribeUserCalendarPeople(
  userId: string,
  callback: (people: CalendarPersonProfile[]) => void
): () => void {
  if (!userId) {
    callback([]);
    return () => {};
  }
  return onSnapshot(
    peopleCol(userId),
    (snap) => {
      const list: CalendarPersonProfile[] = [];
      snap.forEach((d) => {
        const data = d.data() as CalendarPersonProfile;
        if (data?.name) list.push({ ...data, id: d.id });
      });
      list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
      callback(list);
    },
    (err) => {
      console.warn('[calendarPeopleService] subscribe error:', err);
      callback([]);
    }
  );
}

/** Saves or updates a person in the user's private People Directory (no other user can read or edit it). */
export async function upsertUserCalendarPerson(
  userId: string,
  person: CalendarPersonProfile
): Promise<void> {
  if (!userId || !person.id || !person.name.trim()) return;
  const clean: Record<string, any> = {
    id: person.id,
    name: person.name.trim(),
    createdAt: person.createdAt || new Date().toISOString(),
  };
  if (person.avatarUrl) clean.avatarUrl = person.avatarUrl;
  if (person.emoji) clean.emoji = person.emoji;
  if (person.color) clean.color = person.color;
  if (person.sourceChildId) clean.sourceChildId = person.sourceChildId;
  await setDoc(personDoc(userId, person.id), clean, { merge: true });
}

export async function deleteUserCalendarPerson(
  userId: string,
  personId: string
): Promise<void> {
  if (!userId || !personId) return;
  await deleteDoc(personDoc(userId, personId));
}

/**
 * DRY Auto-Sync: Mirrors existing Co-Parenting children (with the user's private WebP avatar)
 * into `users/{uid}/calendarPeople` so they are immediately available in EVERY other calendar
 * without re-typing names or re-uploading photos!
 */
export async function syncChildrenToUserPeople(
  userId: string,
  children: CalendarChild[],
  existingPeople: CalendarPersonProfile[] = []
): Promise<void> {
  if (!userId || !children || children.length === 0) return;
  for (const ch of children) {
    if (!ch?.id || !ch?.name?.trim()) continue;
    const avatarUrl = resolveChildAvatar(ch, userId);
    const pid = `child_${ch.id}`;
    const existing = existingPeople.find((p) => p.id === pid || p.sourceChildId === ch.id);
    // Only write if new or name/avatar changed (avoids unnecessary Firestore writes!)
    if (
      !existing ||
      existing.name !== ch.name.trim() ||
      (avatarUrl && existing.avatarUrl !== avatarUrl)
    ) {
      await upsertUserCalendarPerson(userId, {
        id: existing?.id || pid,
        name: ch.name.trim(),
        avatarUrl: avatarUrl || existing?.avatarUrl,
        emoji: ch.emoji || '🧒',
        color: ch.color || '#0284c7',
        sourceChildId: ch.id,
        createdAt: existing?.createdAt || new Date().toISOString(),
      });
    }
  }
}
