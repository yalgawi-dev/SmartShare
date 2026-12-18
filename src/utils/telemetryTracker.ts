/**
 * SmartShare Zero-Loss Multi-Device User Telemetry & Product Intelligence Tracker
 *
 * Rules:
 * - Single Source of Truth (DRY)
 * - Monotonic Delta-Merge Sync: NEVER overwrites Firestore with a second device's smaller localStorage!
 * - Single Active Space Pointer: prevents 2x double-counting when Global + Space hooks coexist
 * - Apple Screen Time Accuracy: tracks only real active interaction (pauses after 2 min idle)
 */

import { doc, runTransaction } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface TelemetrySessionItem {
  id: string;
  enteredAt: string;
  leftAt?: string;
  durationSeconds: number;
  spaceId?: string;
  spaceTitle?: string;
}

export interface SpaceTelemetryItem {
  id: string;
  title?: string;
  seconds: number;
  visits: number;
  lastVisitAt: string;
}

export interface UserTelemetryPayload {
  totalActiveSeconds: number;
  spaces: Record<string, SpaceTelemetryItem>;
  recentSessions?: TelemetrySessionItem[];
  actions: {
    invoicesCreated: number;
    invoicesApproved: number;
    docsUploaded: number;
    ocrScans: number;
    chatMessages?: number;
  };
  lastSyncedAt?: string;
}

interface TelemetryDeltaPayload {
  seconds: number;
  spaces: Record<string, { id: string; title?: string; seconds: number; visits: number; lastVisitAt: string }>;
  sessions: TelemetrySessionItem[];
  actions: {
    invoicesCreated: number;
    invoicesApproved: number;
    docsUploaded: number;
    ocrScans: number;
    chatMessages: number;
  };
}

const LOCAL_STORAGE_KEY = 'smartshare_user_telemetry_v1';
const DELTA_STORAGE_KEY_PREFIX = 'smartshare_telemetry_delta_v2';
const MIN_SYNC_INTERVAL_MS = 45 * 1000; // Flush unsynced deltas every 45 seconds when active

// Module-level active space & user context so GlobalTelemetryWatcher is the ONLY timer (zero 2x double-counting & zero cross-user leakage!)
let activeSpaceContext: { spaceId?: string; spaceTitle?: string } = {};
let activeTelemetryUserId: string | null = null;
let isFlushingDelta = false;

export function setActiveTelemetryUser(userId?: string | null) {
  activeTelemetryUserId = userId || null;
}

function getDeltaStorageKey(userId?: string | null): string {
  const uid = userId || activeTelemetryUserId;
  return uid ? `${DELTA_STORAGE_KEY_PREFIX}_${uid}` : DELTA_STORAGE_KEY_PREFIX;
}

export function setActiveTelemetrySpace(spaceId?: string, spaceTitle?: string) {
  activeSpaceContext = { spaceId, spaceTitle };
}

export function getActiveTelemetrySpace(): { spaceId?: string; spaceTitle?: string } {
  return activeSpaceContext;
}

function emptyTelemetry(): UserTelemetryPayload {
  return {
    totalActiveSeconds: 0,
    spaces: {},
    recentSessions: [],
    actions: { invoicesCreated: 0, invoicesApproved: 0, docsUploaded: 0, ocrScans: 0, chatMessages: 0 },
  };
}

function emptyDelta(): TelemetryDeltaPayload {
  return {
    seconds: 0,
    spaces: {},
    sessions: [],
    actions: { invoicesCreated: 0, invoicesApproved: 0, docsUploaded: 0, ocrScans: 0, chatMessages: 0 },
  };
}

function getPendingDelta(userId?: string | null): TelemetryDeltaPayload {
  if (typeof window === 'undefined') return emptyDelta();
  try {
    const raw = localStorage.getItem(getDeltaStorageKey(userId));
    if (!raw) return emptyDelta();
    const parsed = JSON.parse(raw);
    return {
      seconds: Number(parsed?.seconds) || 0,
      spaces: parsed?.spaces && typeof parsed.spaces === 'object' ? parsed.spaces : {},
      sessions: Array.isArray(parsed?.sessions) ? parsed.sessions : [],
      actions: {
        invoicesCreated: Number(parsed?.actions?.invoicesCreated) || 0,
        invoicesApproved: Number(parsed?.actions?.invoicesApproved) || 0,
        docsUploaded: Number(parsed?.actions?.docsUploaded) || 0,
        ocrScans: Number(parsed?.actions?.ocrScans) || 0,
        chatMessages: Number(parsed?.actions?.chatMessages) || 0,
      },
    };
  } catch {
    return emptyDelta();
  }
}

function savePendingDelta(delta: TelemetryDeltaPayload, userId?: string | null) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getDeltaStorageKey(userId), JSON.stringify(delta));
  } catch {}
}

export function hasPendingTelemetryDelta(userId?: string | null): boolean {
  const d = getPendingDelta(userId);
  return (
    d.seconds > 0 ||
    d.sessions.length > 0 ||
    Object.keys(d.spaces).length > 0 ||
    d.actions.invoicesCreated > 0 ||
    d.actions.invoicesApproved > 0 ||
    d.actions.docsUploaded > 0 ||
    d.actions.ocrScans > 0 ||
    d.actions.chatMessages > 0
  );
}

export function getLocalTelemetry(): UserTelemetryPayload {
  if (typeof window === 'undefined') return emptyTelemetry();
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        totalActiveSeconds: parsed.totalActiveSeconds || 0,
        spaces: parsed.spaces || {},
        recentSessions: Array.isArray(parsed.recentSessions) ? parsed.recentSessions : [],
        actions: {
          invoicesCreated: parsed.actions?.invoicesCreated || 0,
          invoicesApproved: parsed.actions?.invoicesApproved || 0,
          docsUploaded: parsed.actions?.docsUploaded || 0,
          ocrScans: parsed.actions?.ocrScans || 0,
          chatMessages: parsed.actions?.chatMessages || 0,
        },
        lastSyncedAt: parsed.lastSyncedAt,
      };
    }
  } catch (e) {
    console.warn('Error reading local telemetry:', e);
  }
  return emptyTelemetry();
}

export function saveLocalTelemetry(data: UserTelemetryPayload) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

/**
 * Record active dwell time (accumulates in both local mirror AND unsynced multi-device delta)
 */
export function addActiveSeconds(seconds: number, spaceId?: string, spaceTitle?: string) {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const safeSec = Math.min(Math.round(seconds), 120); // Cap single tick to prevent wake-from-sleep spikes
  const nowIso = new Date().toISOString();

  // 1. Update local mirror
  const current = getLocalTelemetry();
  current.totalActiveSeconds = (current.totalActiveSeconds || 0) + safeSec;
  if (spaceId) {
    if (!current.spaces[spaceId]) {
      current.spaces[spaceId] = { id: spaceId, title: spaceTitle || 'מרחב', seconds: 0, visits: 0, lastVisitAt: nowIso };
    }
    current.spaces[spaceId].seconds = (current.spaces[spaceId].seconds || 0) + safeSec;
    current.spaces[spaceId].lastVisitAt = nowIso;
    if (spaceTitle) current.spaces[spaceId].title = spaceTitle;
  }
  saveLocalTelemetry(current);

  // 2. Accumulate into unsynced delta (merged additively onto cloud!)
  const delta = getPendingDelta();
  delta.seconds += safeSec;
  if (spaceId) {
    if (!delta.spaces[spaceId]) {
      delta.spaces[spaceId] = { id: spaceId, title: spaceTitle || 'מרחב', seconds: 0, visits: 0, lastVisitAt: nowIso };
    }
    delta.spaces[spaceId].seconds += safeSec;
    delta.spaces[spaceId].lastVisitAt = nowIso;
    if (spaceTitle) delta.spaces[spaceId].title = spaceTitle;
  }
  savePendingDelta(delta);
}

/**
 * Record visit count when a space is entered
 */
export function recordSpaceEnter(spaceId: string, spaceTitle?: string) {
  if (!spaceId) return;
  const nowIso = new Date().toISOString();

  const current = getLocalTelemetry();
  if (!current.spaces[spaceId]) {
    current.spaces[spaceId] = { id: spaceId, title: spaceTitle || 'מרחב', seconds: 0, visits: 0, lastVisitAt: nowIso };
  }
  current.spaces[spaceId].visits = (current.spaces[spaceId].visits || 0) + 1;
  current.spaces[spaceId].lastVisitAt = nowIso;
  if (spaceTitle) current.spaces[spaceId].title = spaceTitle;
  saveLocalTelemetry(current);

  const delta = getPendingDelta();
  if (!delta.spaces[spaceId]) {
    delta.spaces[spaceId] = { id: spaceId, title: spaceTitle || 'מרחב', seconds: 0, visits: 0, lastVisitAt: nowIso };
  }
  delta.spaces[spaceId].visits += 1;
  delta.spaces[spaceId].lastVisitAt = nowIso;
  if (spaceTitle) delta.spaces[spaceId].title = spaceTitle;
  savePendingDelta(delta);
}

/**
 * Record a completed session chunk (enteredAt, leftAt, duration)
 */
export function recordTelemetrySession(session: {
  enteredAt: string;
  leftAt?: string;
  durationSeconds: number;
  spaceId?: string;
  spaceTitle?: string;
}) {
  if (session.durationSeconds < 5 || session.durationSeconds > 14400) return;
  const newSession: TelemetrySessionItem = {
    id: `sess_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    enteredAt: session.enteredAt,
    leftAt: session.leftAt || new Date().toISOString(),
    durationSeconds: session.durationSeconds,
    spaceId: session.spaceId,
    spaceTitle: session.spaceTitle || 'מרחב ראשי',
  };

  const current = getLocalTelemetry();
  current.recentSessions = [newSession, ...(current.recentSessions || [])].slice(0, 30);
  saveLocalTelemetry(current);

  const delta = getPendingDelta();
  delta.sessions = [newSession, ...delta.sessions].slice(0, 15);
  savePendingDelta(delta);
}

/**
 * Record key action events (creation, approval, OCR)
 */
export function recordTelemetryAction(
  actionType: 'invoiceCreate' | 'invoiceApprove' | 'docUpload' | 'ocrScan' | 'chatMessage'
) {
  const current = getLocalTelemetry();
  const delta = getPendingDelta();
  if (actionType === 'invoiceCreate') {
    current.actions.invoicesCreated = (current.actions.invoicesCreated || 0) + 1;
    delta.actions.invoicesCreated += 1;
  }
  if (actionType === 'invoiceApprove') {
    current.actions.invoicesApproved = (current.actions.invoicesApproved || 0) + 1;
    delta.actions.invoicesApproved += 1;
  }
  if (actionType === 'docUpload') {
    current.actions.docsUploaded = (current.actions.docsUploaded || 0) + 1;
    delta.actions.docsUploaded += 1;
  }
  if (actionType === 'ocrScan') {
    current.actions.ocrScans = (current.actions.ocrScans || 0) + 1;
    delta.actions.ocrScans += 1;
  }
  if (actionType === 'chatMessage') {
    current.actions.chatMessages = (current.actions.chatMessages || 0) + 1;
    delta.actions.chatMessages += 1;
  }
  saveLocalTelemetry(current);
  savePendingDelta(delta);
}

/**
 * Monotonically merges unsynced local deltas onto the authoritative cloud telemetry in Firestore.
 * Guarantees multi-device usage (Phone + Desktop + Browser) ADDS UP accurately and NEVER wipes previous time!
 */
export async function flushTelemetryDeltaToFirestore(userId: string): Promise<boolean> {
  if (typeof window === 'undefined' || !userId || isFlushingDelta) return false;
  if (!hasPendingTelemetryDelta(userId)) return false;

  isFlushingDelta = true;
  try {
    const deltaSnapshot = getPendingDelta(userId);
    const userRef = doc(db, 'users', userId);
    const nowIso = new Date().toISOString();

    const mergedPayload = await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) return null;
      const cloudRaw = snap.data()?.telemetry as Partial<UserTelemetryPayload> | undefined;

      const mergedSpaces: Record<string, SpaceTelemetryItem> = {};
      if (cloudRaw?.spaces && typeof cloudRaw.spaces === 'object') {
        for (const [sid, s] of Object.entries(cloudRaw.spaces)) {
          if (s && typeof s === 'object') {
            mergedSpaces[sid] = {
              id: sid,
              title: s.title || 'מרחב',
              seconds: Number(s.seconds) || 0,
              visits: Number(s.visits) || 0,
              lastVisitAt: s.lastVisitAt || nowIso,
            };
          }
        }
      }

      for (const [sid, dSpace] of Object.entries(deltaSnapshot.spaces)) {
        if (!mergedSpaces[sid]) {
          mergedSpaces[sid] = {
            id: sid,
            title: dSpace.title || 'מרחב',
            seconds: dSpace.seconds || 0,
            visits: dSpace.visits || 0,
            lastVisitAt: dSpace.lastVisitAt || nowIso,
          };
        } else {
          mergedSpaces[sid] = {
            ...mergedSpaces[sid],
            title: dSpace.title || mergedSpaces[sid].title,
            seconds: (mergedSpaces[sid].seconds || 0) + (dSpace.seconds || 0),
            visits: (mergedSpaces[sid].visits || 0) + (dSpace.visits || 0),
            lastVisitAt:
              dSpace.lastVisitAt && dSpace.lastVisitAt > (mergedSpaces[sid].lastVisitAt || '')
                ? dSpace.lastVisitAt
                : mergedSpaces[sid].lastVisitAt,
          };
        }
      }

      const existingSessions = Array.isArray(cloudRaw?.recentSessions) ? cloudRaw!.recentSessions! : [];
      const seenIds = new Set(existingSessions.map((s) => s.id));
      const newUniqueSessions = deltaSnapshot.sessions.filter((s) => !seenIds.has(s.id));
      const mergedSessions = [...newUniqueSessions, ...existingSessions].slice(0, 30);

      const nextPayload: UserTelemetryPayload = {
        totalActiveSeconds: (Number(cloudRaw?.totalActiveSeconds) || 0) + deltaSnapshot.seconds,
        spaces: mergedSpaces,
        recentSessions: mergedSessions,
        actions: {
          invoicesCreated: (Number(cloudRaw?.actions?.invoicesCreated) || 0) + deltaSnapshot.actions.invoicesCreated,
          invoicesApproved: (Number(cloudRaw?.actions?.invoicesApproved) || 0) + deltaSnapshot.actions.invoicesApproved,
          docsUploaded: (Number(cloudRaw?.actions?.docsUploaded) || 0) + deltaSnapshot.actions.docsUploaded,
          ocrScans: (Number(cloudRaw?.actions?.ocrScans) || 0) + deltaSnapshot.actions.ocrScans,
          chatMessages: (Number(cloudRaw?.actions?.chatMessages) || 0) + deltaSnapshot.actions.chatMessages,
        },
        lastSyncedAt: nowIso,
      };

      tx.update(userRef, {
        telemetry: nextPayload,
        lastActiveAt: nowIso,
      });

      return nextPayload;
    });

    if (!mergedPayload) return false;

    // Clear ONLY the flushed delta (preserve any new ticks accumulated while the request was in flight)
    const afterDelta = getPendingDelta(userId);
    afterDelta.seconds = Math.max(0, afterDelta.seconds - deltaSnapshot.seconds);
    afterDelta.actions.invoicesCreated = Math.max(0, afterDelta.actions.invoicesCreated - deltaSnapshot.actions.invoicesCreated);
    afterDelta.actions.invoicesApproved = Math.max(0, afterDelta.actions.invoicesApproved - deltaSnapshot.actions.invoicesApproved);
    afterDelta.actions.docsUploaded = Math.max(0, afterDelta.actions.docsUploaded - deltaSnapshot.actions.docsUploaded);
    afterDelta.actions.ocrScans = Math.max(0, afterDelta.actions.ocrScans - deltaSnapshot.actions.ocrScans);
    afterDelta.actions.chatMessages = Math.max(0, afterDelta.actions.chatMessages - deltaSnapshot.actions.chatMessages);
    const flushedSessionIds = new Set(deltaSnapshot.sessions.map((s) => s.id));
    afterDelta.sessions = afterDelta.sessions.filter((s) => !flushedSessionIds.has(s.id));
    for (const [sid, dSpace] of Object.entries(deltaSnapshot.spaces)) {
      if (afterDelta.spaces[sid]) {
        afterDelta.spaces[sid].seconds = Math.max(0, afterDelta.spaces[sid].seconds - dSpace.seconds);
        afterDelta.spaces[sid].visits = Math.max(0, afterDelta.spaces[sid].visits - dSpace.visits);
        if (afterDelta.spaces[sid].seconds === 0 && afterDelta.spaces[sid].visits === 0) {
          delete afterDelta.spaces[sid];
        }
      }
    }
    savePendingDelta(afterDelta, userId);
    saveLocalTelemetry(mergedPayload);
    return true;
  } catch (err) {
    // Offline or transient error: keep pending delta intact for next flush!
    return false;
  } finally {
    isFlushingDelta = false;
  }
}

export function shouldSyncTelemetry(): boolean {
  if (typeof window === 'undefined') return false;
  return hasPendingTelemetryDelta();
}

export function prepareSyncPayload(): UserTelemetryPayload {
  const current = getLocalTelemetry();
  current.lastSyncedAt = new Date().toISOString();
  saveLocalTelemetry(current);
  return current;
}

export function triggerTelemetrySyncNow() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('smartshare:sync_telemetry_request'));
}

export function getNextSyncEstimate(): { lastSyncedAt?: string; nextSyncEstimate?: string } {
  const current = getLocalTelemetry();
  if (!current.lastSyncedAt) {
    return { lastSyncedAt: undefined, nextSyncEstimate: 'בסנכרון הקרוב (ממתין לפעילות)' };
  }
  const nextTime = new Date(current.lastSyncedAt).getTime() + MIN_SYNC_INTERVAL_MS;
  const isReady = Date.now() >= nextTime;
  return {
    lastSyncedAt: current.lastSyncedAt,
    nextSyncEstimate: isReady ? 'מוכן לסנכרון בפעולה הבאה' : `בעוד ${Math.ceil((nextTime - Date.now()) / 60000)} דקות`,
  };
}
