'use client';

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { CalendarEventItem } from '@/types/calendar';
import type { CalendarDateRange } from './calendarService';

export interface CalendarLayerMember {
  id: string;
  name: string;
  phone?: string;
  role: 'owner' | 'partner';
  joinedAt: string;
}

export interface KidsLayerProgress {
  xp: number;
  streakDays: number;
  lastActiveDate: string; // YYYY-MM-DD
  completedCount: number;
}

export interface StandaloneCalendarLayer {
  id: string;
  title: string;
  icon: string;
  color: string;
  mode: 'parenting' | 'general';
  /** Enables Teen/Kids gamification (XP, daily streak, reward progress) ONLY for non-owner kids in this layer */
  isKidsLayer?: boolean;
  kidsRewardGoalXp?: number;
  kidsRewardTitle?: string;
  kidsProgressByUser?: Record<string, KidsLayerProgress>;
  ownerId: string;
  ownerName: string;
  memberIds: string[];
  members: CalendarLayerMember[];
  inviteCode: string;
  linkedSpaceId?: string;
  createdAt: string;
  updatedAt?: string;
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
 * Subscribe to all standalone Calendar Layers where the user is an owner or partner.
 */
export function subscribeUserCalendarLayers(
  userId: string,
  onUpdate: (layers: StandaloneCalendarLayer[]) => void
): () => void {
  if (!userId) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'calendar_layers'),
    where('memberIds', 'array-contains', userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: StandaloneCalendarLayer[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...(d.data() as Omit<StandaloneCalendarLayer, 'id'>) });
      });
      list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
      onUpdate(list);
    },
    (err) => {
      console.warn('[CalendarLayers] subscription warning:', err);
      onUpdate([]);
    }
  );
}

/**
 * Creates a brand-new standalone Calendar Layer independent of any Space.
 */
export async function createStandaloneCalendarLayer(params: {
  title: string;
  icon: string;
  color: string;
  mode: 'parenting' | 'general';
  ownerId: string;
  ownerName: string;
  ownerPhone?: string;
  linkedSpaceId?: string;
}): Promise<StandaloneCalendarLayer> {
  const id = `cal_layer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const inviteCode = `cl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  const layer: StandaloneCalendarLayer = {
    id,
    title: params.title.trim(),
    icon: params.icon || '📅',
    color: params.color || '#4f46e5',
    mode: params.mode || 'general',
    ownerId: params.ownerId,
    ownerName: params.ownerName || 'משתמש',
    memberIds: [params.ownerId],
    members: [
      {
        id: params.ownerId,
        name: params.ownerName || 'משתמש',
        ...(params.ownerPhone ? { phone: params.ownerPhone } : {}),
        role: 'owner',
        joinedAt: now,
      },
    ],
    inviteCode,
    ...(params.linkedSpaceId ? { linkedSpaceId: params.linkedSpaceId } : {}),
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(db, 'calendar_layers', id), sanitize(layer));
  return layer;
}

/**
 * Joins a user into a standalone Calendar Layer using its inviteCode (`/calendar?joinLayer=<code>`).
 */
export async function joinCalendarLayerByInviteCode(
  inviteCode: string,
  joiner: { id: string; name: string; phone?: string }
): Promise<{ joined: boolean; layerTitle?: string; layerId?: string }> {
  if (!inviteCode || !joiner.id) return { joined: false };
  try {
    const q = query(
      collection(db, 'calendar_layers'),
      where('inviteCode', '==', inviteCode)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { joined: false };

    const layerDoc = snap.docs[0];
    const data = layerDoc.data() as StandaloneCalendarLayer;
    const memberIds = Array.isArray(data.memberIds) ? [...data.memberIds] : [];
    const members = Array.isArray(data.members) ? [...data.members] : [];

    if (!memberIds.includes(joiner.id)) {
      memberIds.push(joiner.id);
      members.push({
        id: joiner.id,
        name: joiner.name || 'שותף',
        ...(joiner.phone ? { phone: joiner.phone } : {}),
        role: 'partner',
        joinedAt: new Date().toISOString(),
      });
      await updateDoc(doc(db, 'calendar_layers', layerDoc.id), sanitize({
        memberIds,
        members,
        updatedAt: new Date().toISOString(),
      }));
    }

    return { joined: true, layerTitle: data.title, layerId: layerDoc.id };
  } catch (err) {
    console.warn('[CalendarLayers] join error:', err);
    return { joined: false };
  }
}

export async function addDirectPartnerToCalendarLayer(
  layer: StandaloneCalendarLayer,
  partner: { id: string; name: string; phone?: string }
): Promise<boolean> {
  if (!layer.id || !partner.id || partner.id === layer.ownerId) return false;
  const memberIds = Array.isArray(layer.memberIds) ? [...layer.memberIds] : [];
  const members = Array.isArray(layer.members) ? [...layer.members] : [];
  if (memberIds.includes(partner.id)) return true;
  memberIds.push(partner.id);
  members.push({
    id: partner.id,
    name: partner.name || 'שותף',
    ...(partner.phone ? { phone: partner.phone } : {}),
    role: 'partner',
    joinedAt: new Date().toISOString(),
  });
  await updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
    memberIds,
    members,
    updatedAt: new Date().toISOString(),
  }));
  return true;
}

export async function removePartnerFromCalendarLayer(
  layer: StandaloneCalendarLayer,
  partnerId: string
): Promise<void> {
  if (!layer.id || partnerId === layer.ownerId) return;
  const nextMemberIds = (layer.memberIds || []).filter((id) => id !== partnerId);
  const nextMembers = (layer.members || []).filter((m) => m.id !== partnerId);
  await updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
    memberIds: nextMemberIds,
    members: nextMembers,
    updatedAt: new Date().toISOString(),
  }));
}

export async function updateStandaloneCalendarLayer(
  layerId: string,
  patch: Partial<
    Pick<
      StandaloneCalendarLayer,
      'title' | 'icon' | 'color' | 'mode' | 'isKidsLayer' | 'kidsRewardGoalXp' | 'kidsRewardTitle'
    >
  >
): Promise<void> {
  if (!layerId) return;
  await updateDoc(
    doc(db, 'calendar_layers', layerId),
    sanitize({
      ...patch,
      updatedAt: new Date().toISOString(),
    })
  );
}

/**
 * Awards XP & updates Daily Streak for a kid/teen inside a Kids Calendar Layer.
 * Returns whether the reward goal was just crossed on this action.
 */
export async function awardKidsLayerXp(
  layer: StandaloneCalendarLayer,
  userId: string,
  deltaXp: number
): Promise<{ nextXp: number; nextStreak: number; justReachedGoal: boolean }> {
  if (!layer?.id || !userId || deltaXp <= 0) {
    return { nextXp: 0, nextStreak: 0, justReachedGoal: false };
  }
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayIso = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;

  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
  };
  const nextXp = (prev.xp || 0) + deltaXp;
  const nextStreak =
    prev.lastActiveDate === todayIso
      ? Math.max(1, prev.streakDays || 1)
      : prev.lastActiveDate === yesterdayIso
        ? (prev.streakDays || 0) + 1
        : 1;
  const nextProgress: KidsLayerProgress = {
    xp: nextXp,
    streakDays: nextStreak,
    lastActiveDate: todayIso,
    completedCount: (prev.completedCount || 0) + 1,
  };

  await updateDoc(doc(db, 'calendar_layers', layer.id), {
    [`kidsProgressByUser.${userId}`]: nextProgress,
    updatedAt: new Date().toISOString(),
  });

  const goal = Number(layer.kidsRewardGoalXp || 200);
  const justReachedGoal = goal > 0 && (prev.xp || 0) < goal && nextXp >= goal;
  return { nextXp, nextStreak, justReachedGoal };
}

export async function deleteStandaloneCalendarLayer(layerId: string): Promise<void> {
  await deleteDoc(doc(db, 'calendar_layers', layerId));
}

/**
 * Subscribe to events inside a standalone Calendar Layer (3-month sliding window).
 */
export function subscribeLayerCalendarEvents(
  layerId: string,
  onUpdate: (events: CalendarEventItem[]) => void,
  dateRange?: CalendarDateRange
): () => void {
  const colRef = collection(db, 'calendar_layers', layerId, 'events');
  const targetQuery =
    dateRange?.startDate && dateRange?.endDate
      ? query(colRef, where('date', '>=', dateRange.startDate), where('date', '<=', dateRange.endDate))
      : colRef;

  return onSnapshot(
    targetQuery,
    (snap) => {
      const items: CalendarEventItem[] = [];
      snap.forEach((d) => {
        items.push({
          id: d.id,
          ...(d.data() as Omit<CalendarEventItem, 'id'>),
          spaceId: `layer:${layerId}`,
          visibility: 'shared',
        });
      });
      items.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
      onUpdate(items);
    },
    (err) => {
      console.warn('[CalendarLayers] layer events warning:', err);
      onUpdate([]);
    }
  );
}

export async function createLayerCalendarEvent(
  layerId: string,
  eventInput: Omit<CalendarEventItem, 'id' | 'createdAt'>
): Promise<CalendarEventItem> {
  const id = `lay_ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const item: CalendarEventItem = {
    ...eventInput,
    id,
    spaceId: `layer:${layerId}`,
    visibility: 'shared',
    createdAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'calendar_layers', layerId, 'events', id), sanitize(item));
  return item;
}

export async function updateLayerCalendarEvent(
  layerId: string,
  eventId: string,
  patch: Partial<Omit<CalendarEventItem, 'id' | 'createdAt'>>
): Promise<void> {
  await updateDoc(
    doc(db, 'calendar_layers', layerId, 'events', eventId),
    sanitize({ ...patch, updatedAt: new Date().toISOString() })
  );
}

export async function deleteLayerCalendarEvent(layerId: string, eventId: string): Promise<void> {
  await deleteDoc(doc(db, 'calendar_layers', layerId, 'events', eventId));
}

export async function softDeleteLayerCalendarEvent(
  layerId: string,
  eventId: string,
  deletedBy: string,
  deletedByName: string
): Promise<void> {
  await updateDoc(
    doc(db, 'calendar_layers', layerId, 'events', eventId),
    sanitize({
      deletedAt: new Date().toISOString(),
      deletedBy,
      deletedByName,
    })
  );
}
