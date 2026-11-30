/**
 * SmartCalendar Headless Service Layer (Firestore Subcollections + AI Assistant Ready)
 *
 * Stored cleanly under `spaces/{spaceId}/smartCalendar/*` so it NEVER bloats the main space document
 * and stays 100% decoupled from Finance / Vault / FileShare engines (Rule 16).
 *
 * All exported mutators are UI-agnostic Action Primitives so the Personal Assistant (Dana)
 * can invoke them directly in Phase 1.5 without duplicating logic (Rule 4 DRY).
 */

import { db } from '@/lib/firebase';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

export interface CalendarDateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}
import {
  CalendarEventItem,
  SchoolBreakItem,
  SmartCalendarConfig,
  SpecialPeriodItem,
  SwapRequestItem,
} from '@/types/calendar';

function sanitize<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Resolves a calendar hostId to its Firestore root collection (100% DRY — Rule 4):
 * - `'layer:<layerId>'` -> `calendar_layers/{layerId}` (100% standalone, zero Space dependency!)
 * - `'<spaceId>'`       -> `spaces/{spaceId}` (Space-hosted calendar)
 */
function getCalendarRoot(hostId: string): { col: 'calendar_layers' | 'spaces'; id: string } {
  if (hostId.startsWith('layer:')) {
    return { col: 'calendar_layers', id: hostId.slice('layer:'.length) };
  }
  return { col: 'spaces', id: hostId };
}

export function subscribeCalendarConfig(
  hostId: string,
  onUpdate: (config: SmartCalendarConfig | null) => void
): () => void {
  const { col, id } = getCalendarRoot(hostId);
  const ref = doc(db, col, id, 'smartCalendar', 'config');
  return onSnapshot(
    ref,
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as SmartCalendarConfig) : null);
    },
    (err) => {
      console.warn('[SmartCalendar] config listener warning:', err);
      onUpdate(null);
    }
  );
}

export function subscribeCalendarEvents(
  spaceId: string,
  onUpdate: (events: CalendarEventItem[]) => void,
  dateRange?: CalendarDateRange
): () => void {
  const colRef = collection(db, 'spaces', spaceId, 'smartCalendarEvents');
  const targetQuery =
    dateRange?.startDate && dateRange?.endDate
      ? query(colRef, where('date', '>=', dateRange.startDate), where('date', '<=', dateRange.endDate))
      : colRef;
  return onSnapshot(
    targetQuery,
    (snap) => {
      const items: CalendarEventItem[] = [];
      snap.forEach((d) => items.push({ id: d.id, ...(d.data() as Omit<CalendarEventItem, 'id'>) }));
      items.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
      onUpdate(items);
    },
    (err) => {
      console.warn('[SmartCalendar] events listener warning:', err);
      onUpdate([]);
    }
  );
}

export function subscribeCalendarSwaps(
  hostId: string,
  onUpdate: (swaps: SwapRequestItem[]) => void
): () => void {
  const { col, id } = getCalendarRoot(hostId);
  const colRef = collection(db, col, id, 'smartCalendarSwaps');
  return onSnapshot(
    colRef,
    (snap) => {
      const items: SwapRequestItem[] = [];
      snap.forEach((d) => items.push({ id: d.id, ...(d.data() as Omit<SwapRequestItem, 'id'>) }));
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onUpdate(items);
    },
    (err) => {
      console.warn('[SmartCalendar] swaps listener warning:', err);
      onUpdate([]);
    }
  );
}

// ============================================================
// Headless Action Primitives (UI + AI Assistant Ready)
// ============================================================

export async function saveCalendarConfig(
  hostId: string,
  config: SmartCalendarConfig
): Promise<void> {
  const { col, id } = getCalendarRoot(hostId);
  const ref = doc(db, col, id, 'smartCalendar', 'config');
  await setDoc(
    ref,
    sanitize({ ...config, updatedAt: new Date().toISOString() }),
    { merge: true }
  );
}

export async function createCalendarEvent(
  spaceId: string,
  eventInput: Omit<CalendarEventItem, 'id' | 'createdAt'>
): Promise<CalendarEventItem> {
  const id = `cal_ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const item: CalendarEventItem = {
    ...eventInput,
    id,
    createdAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'spaces', spaceId, 'smartCalendarEvents', id), sanitize(item));
  return item;
}

export async function deleteCalendarEvent(spaceId: string, eventId: string): Promise<void> {
  await deleteDoc(doc(db, 'spaces', spaceId, 'smartCalendarEvents', eventId));
}

export async function softDeleteCalendarEvent(
  spaceId: string,
  eventId: string,
  deletedBy: string,
  deletedByName: string
): Promise<void> {
  await updateDoc(doc(db, 'spaces', spaceId, 'smartCalendarEvents', eventId), {
    deletedAt: new Date().toISOString(),
    deletedBy,
    deletedByName,
  });
}

// ============================================================
// Private Personal Calendar Layer (`users/{userId}/personalCalendarEvents`)
// True DB-level privacy: partners in any space NEVER have access to this collection!
// ============================================================

export function subscribePersonalCalendarEvents(
  userId: string,
  onUpdate: (events: CalendarEventItem[]) => void,
  dateRange?: CalendarDateRange
): () => void {
  const colRef = collection(db, 'users', userId, 'personalCalendarEvents');
  const targetQuery =
    dateRange?.startDate && dateRange?.endDate
      ? query(colRef, where('date', '>=', dateRange.startDate), where('date', '<=', dateRange.endDate))
      : colRef;
  return onSnapshot(
    targetQuery,
    (snap) => {
      const items: CalendarEventItem[] = [];
      snap.forEach((d) =>
        items.push({
          id: d.id,
          ...(d.data() as Omit<CalendarEventItem, 'id'>),
          visibility: 'private',
        })
      );
      items.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
      onUpdate(items);
    },
    (err) => {
      console.warn('[SmartCalendar] personal events listener warning:', err);
      onUpdate([]);
    }
  );
}

export async function createPersonalCalendarEvent(
  userId: string,
  eventInput: Omit<CalendarEventItem, 'id' | 'createdAt'>
): Promise<CalendarEventItem> {
  const id = `priv_ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const item: CalendarEventItem = {
    ...eventInput,
    id,
    visibility: 'private',
    createdAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'users', userId, 'personalCalendarEvents', id), sanitize(item));
  return item;
}

export async function deletePersonalCalendarEvent(userId: string, eventId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, 'personalCalendarEvents', eventId));
}

export async function toggleCalendarEventCompleted(
  spaceId: string,
  userId: string,
  event: CalendarEventItem,
  completed: boolean
): Promise<void> {
  if (event.visibility === 'private') {
    await updateDoc(doc(db, 'users', userId, 'personalCalendarEvents', event.id), { completed });
  } else {
    await updateDoc(doc(db, 'spaces', spaceId, 'smartCalendarEvents', event.id), { completed });
  }
}

export async function updateCalendarEvent(
  spaceId: string,
  userId: string,
  event: CalendarEventItem,
  patch: Partial<Omit<CalendarEventItem, 'id' | 'createdAt'>>
): Promise<void> {
  const cleanPatch = sanitize({
    ...patch,
    updatedAt: new Date().toISOString(),
  });
  if (event.visibility === 'private') {
    await updateDoc(doc(db, 'users', userId, 'personalCalendarEvents', event.id), cleanPatch);
  } else {
    await updateDoc(doc(db, 'spaces', spaceId, 'smartCalendarEvents', event.id), cleanPatch);
  }
}

export async function requestCustodySwap(
  hostId: string,
  swapInput: Omit<SwapRequestItem, 'id' | 'createdAt'>
): Promise<SwapRequestItem> {
  const { col, id: rootId } = getCalendarRoot(hostId);
  const id = `cal_sw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const item: SwapRequestItem = {
    ...swapInput,
    id,
    createdAt: new Date().toISOString(),
  };
  await setDoc(doc(db, col, rootId, 'smartCalendarSwaps', id), sanitize(item));
  return item;
}

export async function respondToCustodySwap(
  hostId: string,
  swapId: string,
  status: 'approved' | 'declined',
  respondedBy: string,
  responseNote?: string
): Promise<void> {
  const { col, id: rootId } = getCalendarRoot(hostId);
  await updateDoc(doc(db, col, rootId, 'smartCalendarSwaps', swapId), {
    status,
    respondedBy,
    respondedAt: new Date().toISOString(),
    ...(responseNote ? { responseNote } : {}),
  });
}

export async function deleteSwapRequest(hostId: string, swapId: string): Promise<void> {
  const { col, id: rootId } = getCalendarRoot(hostId);
  await deleteDoc(doc(db, col, rootId, 'smartCalendarSwaps', swapId));
}

export async function addSpecialPeriod(
  spaceId: string,
  currentConfig: SmartCalendarConfig,
  periodInput: Omit<SpecialPeriodItem, 'id' | 'createdAt'>
): Promise<SpecialPeriodItem> {
  const item: SpecialPeriodItem = {
    ...periodInput,
    id: `sp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  await saveCalendarConfig(spaceId, {
    ...currentConfig,
    specialPeriods: [item, ...(currentConfig.specialPeriods || [])],
  });
  return item;
}

export async function upsertSchoolBreak(
  spaceId: string,
  currentConfig: SmartCalendarConfig,
  breakItem: SchoolBreakItem
): Promise<void> {
  const existing = currentConfig.schoolBreaks || [];
  const idx = existing.findIndex((b) => b.id === breakItem.id);
  const next = idx >= 0
    ? existing.map((b, i) => (i === idx ? breakItem : b))
    : [...existing, breakItem];
  await saveCalendarConfig(spaceId, { ...currentConfig, schoolBreaks: next });
}

export async function markAlimonyPaid(
  spaceId: string,
  currentConfig: SmartCalendarConfig,
  yearMonth: string, // YYYY-MM
  markedBy: string,
  amount?: number,
  note?: string
): Promise<void> {
  const nextPaid = {
    ...(currentConfig.alimony.paidMonths || {}),
    [yearMonth]: {
      paidAt: new Date().toISOString(),
      amount: amount ?? currentConfig.alimony.monthlyAmount,
      markedBy,
      note,
    },
  };
  await saveCalendarConfig(spaceId, {
    ...currentConfig,
    alimony: { ...currentConfig.alimony, paidMonths: nextPaid },
  });
}
