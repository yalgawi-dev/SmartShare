'use client';

import { db } from '@/lib/firebase';
import { doc, increment, onSnapshot, setDoc } from 'firebase/firestore';

export interface MonthlyCloudTelemetry {
  monthKey: string; // YYYY-MM
  videoCompressionsCount: number;
  videoGbSecondsUsed: number;
  videoOriginalBytes: number;
  videoCompressedBytes: number;
  videoBytesSaved: number;
  ocrScansCount: number;
  updatedAt?: string;
}

export interface DailyCloudTelemetry {
  dayKey: string; // YYYY-MM-DD
  egressBytesEstimated: number;
  videoUploadsCount: number;
  updatedAt?: string;
}

export function getCurrentMonthKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getCurrentDayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Records a completed cloud video compression into monthly & daily Firestore telemetry buckets.
 * Non-blocking: never interferes with user upload flow.
 */
export async function recordVideoCompressionTelemetry(params: {
  originalBytes: number;
  compressedBytes: number;
  durationMs?: number;
}): Promise<void> {
  try {
    const now = new Date();
    const monthKey = getCurrentMonthKey(now);
    const dayKey = getCurrentDayKey(now);
    const bytesSaved = Math.max(0, params.originalBytes - params.compressedBytes);
    // Function runs with 2GiB RAM -> ~2 GB-seconds per wall-clock second (conservative estimate)
    const wallSec = Math.max(4, Math.round((params.durationMs || 12000) / 1000));
    const gbSeconds = wallSec * 2;

    await Promise.allSettled([
      setDoc(
        doc(db, 'system_telemetry', `monthly_${monthKey}`),
        {
          monthKey,
          videoCompressionsCount: increment(1),
          videoGbSecondsUsed: increment(gbSeconds),
          videoOriginalBytes: increment(params.originalBytes),
          videoCompressedBytes: increment(params.compressedBytes),
          videoBytesSaved: increment(bytesSaved),
          updatedAt: now.toISOString(),
        },
        { merge: true }
      ),
      setDoc(
        doc(db, 'system_telemetry', `daily_${dayKey}`),
        {
          dayKey,
          videoUploadsCount: increment(1),
          // Count initial playback/thumb + raw download transfer conservatively
          egressBytesEstimated: increment(params.compressedBytes),
          updatedAt: now.toISOString(),
        },
        { merge: true }
      ),
    ]);
  } catch (err) {
    console.warn('[cloudQuotaTelemetry] non-fatal telemetry write error:', err);
  }
}

/**
 * Records estimated egress bytes (e.g., when a video or large file is opened/downloaded).
 */
export async function recordDailyEgressTelemetry(bytes: number): Promise<void> {
  if (!bytes || bytes <= 0) return;
  try {
    const now = new Date();
    const dayKey = getCurrentDayKey(now);
    await setDoc(
      doc(db, 'system_telemetry', `daily_${dayKey}`),
      {
        dayKey,
        egressBytesEstimated: increment(bytes),
        updatedAt: now.toISOString(),
      },
      { merge: true }
    );
  } catch {
    // non-fatal
  }
}

export function subscribeMonthlyCloudTelemetry(
  onUpdate: (data: MonthlyCloudTelemetry) => void
): () => void {
  const monthKey = getCurrentMonthKey();
  const empty: MonthlyCloudTelemetry = {
    monthKey,
    videoCompressionsCount: 0,
    videoGbSecondsUsed: 0,
    videoOriginalBytes: 0,
    videoCompressedBytes: 0,
    videoBytesSaved: 0,
    ocrScansCount: 0,
  };
  return onSnapshot(
    doc(db, 'system_telemetry', `monthly_${monthKey}`),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(empty);
        return;
      }
      const d = snap.data() || {};
      onUpdate({
        monthKey,
        videoCompressionsCount: Number(d.videoCompressionsCount) || 0,
        videoGbSecondsUsed: Number(d.videoGbSecondsUsed) || 0,
        videoOriginalBytes: Number(d.videoOriginalBytes) || 0,
        videoCompressedBytes: Number(d.videoCompressedBytes) || 0,
        videoBytesSaved: Number(d.videoBytesSaved) || 0,
        ocrScansCount: Number(d.ocrScansCount) || 0,
        updatedAt: d.updatedAt,
      });
    },
    () => onUpdate(empty)
  );
}

export function subscribeDailyCloudTelemetry(
  onUpdate: (data: DailyCloudTelemetry) => void
): () => void {
  const dayKey = getCurrentDayKey();
  const empty: DailyCloudTelemetry = {
    dayKey,
    egressBytesEstimated: 0,
    videoUploadsCount: 0,
  };
  return onSnapshot(
    doc(db, 'system_telemetry', `daily_${dayKey}`),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(empty);
        return;
      }
      const d = snap.data() || {};
      onUpdate({
        dayKey,
        egressBytesEstimated: Number(d.egressBytesEstimated) || 0,
        videoUploadsCount: Number(d.videoUploadsCount) || 0,
        updatedAt: d.updatedAt,
      });
    },
    () => onUpdate(empty)
  );
}
