'use client';

import {
  addDoc,
  collection,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface CalendarVisitLog {
  id: string;
  userId: string;
  userName: string;
  timestamp: string; // ISO
  dateYmd: string;   // Local YYYY-MM-DD
  hour: number;      // Local 0..23
  dayOfWeek: number; // Local 0 (Sun) .. 6 (Sat)
  deviceType: 'ios' | 'android' | 'desktop';
  isPwa: boolean;
  isKidAccount: boolean;
  /** Real active dwell time in seconds (counted only while visible & active within last 2 min) */
  dwellSeconds?: number;
}

const THROTTLE_MS = 15 * 60 * 1000; // Max 1 visit log per 15 minutes per user session

function detectDeviceType(): 'ios' | 'android' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function detectIsPwa(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function toLocalYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Logs a lightweight, throttled (15-min) calendar visit to Firestore `calendar_visit_logs`.
 * Returns the active visit document ID (new or cached from the current 15-min window) so real
 * active dwell time can be accumulated onto the same visit record.
 */
export async function logCalendarVisit(params: {
  userId: string;
  userName: string;
  isKidAccount?: boolean;
}): Promise<string | null> {
  if (!params.userId || typeof window === 'undefined') return null;
  try {
    const tsKey = `smartshare_cal_visit_ts_${params.userId}`;
    const docKey = `smartshare_cal_visit_doc_${params.userId}`;
    const lastTs = Number(window.sessionStorage.getItem(tsKey) || '0');
    const cachedDocId = window.sessionStorage.getItem(docKey) || null;
    const nowMs = Date.now();
    if (lastTs && nowMs - lastTs < THROTTLE_MS && cachedDocId) {
      return cachedDocId;
    }
    window.sessionStorage.setItem(tsKey, String(nowMs));

    const now = new Date();
    const docRef = await addDoc(collection(db, 'calendar_visit_logs'), {
      userId: params.userId,
      userName: (params.userName || 'משתמש').trim(),
      timestamp: now.toISOString(),
      dateYmd: toLocalYmd(now),
      hour: now.getHours(),
      dayOfWeek: now.getDay(),
      deviceType: detectDeviceType(),
      isPwa: detectIsPwa(),
      isKidAccount: Boolean(params.isKidAccount),
      dwellSeconds: 0,
    });
    window.sessionStorage.setItem(docKey, docRef.id);
    return docRef.id;
  } catch {
    // Non-critical telemetry
    return null;
  }
}

/**
 * Atomically increments real active dwell seconds on an existing calendar visit log.
 */
export async function addCalendarVisitDwell(docId: string, deltaSeconds: number): Promise<void> {
  const cleanSec = Math.round(deltaSeconds);
  if (!docId || cleanSec < 5) return;
  try {
    await updateDoc(doc(db, 'calendar_visit_logs', docId), {
      dwellSeconds: increment(Math.min(cleanSec, 600)),
    });
  } catch {
    // Non-critical telemetry
  }
}

/**
 * Real Active Dwell-Time Tracker (Zero Fake Idle Time — Rule 9):
 * Counts active seconds ONLY when `document.visibilityState === 'visible'` AND the user interacted
 * within the last 120 seconds. Flushes every 30s and on page hide / unmount.
 */
export function startCalendarDwellTracker(getDocId: () => string | null): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

  const IDLE_CUTOFF_MS = 120_000;
  let lastActivityMs = Date.now();
  let accumulatedSec = 0;

  const markActivity = () => {
    lastActivityMs = Date.now();
  };

  const flush = () => {
    const docId = getDocId();
    if (!docId || accumulatedSec < 5) return;
    const toSend = accumulatedSec;
    accumulatedSec = 0;
    void addCalendarVisitDwell(docId, toSend);
  };

  const tickId = window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - lastActivityMs > IDLE_CUTOFF_MS) return;
    accumulatedSec += 5;
    if (accumulatedSec >= 30) {
      flush();
    }
  }, 5000);

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      flush();
    } else {
      lastActivityMs = Date.now();
    }
  };

  const activityEvents: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
  activityEvents.forEach((ev) => window.addEventListener(ev, markActivity, { passive: true }));
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', flush);

  return () => {
    window.clearInterval(tickId);
    flush();
    activityEvents.forEach((ev) => window.removeEventListener(ev, markActivity));
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', flush);
  };
}

/**
 * Fetches calendar visit logs for a specific user (used by Parent Kid Report).
 * Uses a single-field `where('userId', '==', userId)` query + in-memory date filtering so no
 * composite Firestore index is required.
 */
export async function fetchUserCalendarVisitLogs(
  userId: string,
  daysBack = 30
): Promise<CalendarVisitLog[]> {
  if (!userId) return [];
  try {
    const since = new Date();
    since.setDate(since.getDate() - Math.max(1, daysBack));
    const sinceIso = since.toISOString();

    const q = query(
      collection(db, 'calendar_visit_logs'),
      where('userId', '==', userId),
      limit(250)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CalendarVisitLog, 'id'>),
      }))
      .filter((row) => (row.timestamp || '') >= sinceIso)
      .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  } catch (err) {
    console.warn('[CalendarAnalytics] fetchUserCalendarVisitLogs failed:', err);
    return [];
  }
}

/**
 * Fetches recent calendar visit logs for Admin Analytics (last N days, up to 500 records).
 */
export async function fetchCalendarVisitLogs(daysBack = 30): Promise<CalendarVisitLog[]> {
  try {
    const since = new Date();
    since.setDate(since.getDate() - Math.max(1, daysBack));
    const sinceIso = since.toISOString();
    const q = query(
      collection(db, 'calendar_visit_logs'),
      where('timestamp', '>=', sinceIso),
      orderBy('timestamp', 'desc'),
      limit(500)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CalendarVisitLog, 'id'>),
    }));
  } catch (err) {
    console.warn('[CalendarAnalytics] fetch failed:', err);
    return [];
  }
}
