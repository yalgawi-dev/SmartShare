'use client';

import { addDoc, collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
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
 * Non-blocking and silent on error — never slows down or interrupts the user's calendar.
 */
export async function logCalendarVisit(params: {
  userId: string;
  userName: string;
  isKidAccount?: boolean;
}): Promise<void> {
  if (!params.userId || typeof window === 'undefined') return;
  try {
    const key = `smartshare_cal_visit_ts_${params.userId}`;
    const lastTs = Number(window.sessionStorage.getItem(key) || '0');
    const nowMs = Date.now();
    if (lastTs && nowMs - lastTs < THROTTLE_MS) return;
    window.sessionStorage.setItem(key, String(nowMs));

    const now = new Date();
    await addDoc(collection(db, 'calendar_visit_logs'), {
      userId: params.userId,
      userName: (params.userName || 'משתמש').trim(),
      timestamp: now.toISOString(),
      dateYmd: toLocalYmd(now),
      hour: now.getHours(),
      dayOfWeek: now.getDay(),
      deviceType: detectDeviceType(),
      isPwa: detectIsPwa(),
      isKidAccount: Boolean(params.isKidAccount),
    });
  } catch {
    // Non-critical telemetry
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
