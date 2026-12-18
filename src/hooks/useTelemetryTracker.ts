'use client';

import { useEffect, useRef } from 'react';
import {
  addActiveSeconds,
  recordSpaceEnter,
  recordTelemetrySession,
  setActiveTelemetrySpace,
  setActiveTelemetryUser,
  getActiveTelemetrySpace,
  flushTelemetryDeltaToFirestore,
} from '../utils/telemetryTracker';
import { useAuth } from '../app/context/AuthContext';

const IDLE_TIMEOUT_MS = 2 * 60 * 1000; // Pause counting after 2 minutes without real user interaction (Apple Screen Time accuracy)
const FLUSH_INTERVAL_MS = 45 * 1000; // Additive delta sync to Firestore every 45s so short mobile visits & lastActiveAt are NEVER lost!

/**
 * useTelemetryTracker:
 * - When called WITH `currentSpaceId` (inside `/space/[id]`): registers the active space context & visit ONLY
 *   (NEVER spawns a duplicate timer — eliminates 2x double-counting!).
 * - When called WITHOUT `currentSpaceId` (once globally in `Providers.tsx`): runs the single 15s active-interaction
 *   heartbeat + additive cloud delta sync (NEVER overwrites other devices' dwell time!).
 */
export function useTelemetryTracker(currentSpaceId?: string, currentSpaceTitle?: string) {
  const { user } = useAuth();
  const lastTickRef = useRef<number>(Date.now());
  const lastInteractionRef = useRef<number>(Date.now());
  const activeSessionStartRef = useRef<number>(Date.now());
  const activeSessionSecondsRef = useRef<number>(0);
  const lastFlushRef = useRef<number>(Date.now());

  // Mode A: Space-level registration ONLY (no duplicate timer!)
  useEffect(() => {
    if (!currentSpaceId) return;
    setActiveTelemetrySpace(currentSpaceId, currentSpaceTitle);
    recordSpaceEnter(currentSpaceId, currentSpaceTitle);
    return () => {
      const cur = getActiveTelemetrySpace();
      if (cur.spaceId === currentSpaceId) {
        setActiveTelemetrySpace(undefined, undefined);
      }
    };
  }, [currentSpaceId, currentSpaceTitle]);

  // Mode B: Single Global Heartbeat Watcher (runs ONLY when currentSpaceId is undefined)
  useEffect(() => {
    if (typeof window === 'undefined' || currentSpaceId) return;
    setActiveTelemetryUser(user?.id || null);

    lastTickRef.current = Date.now();
    lastInteractionRef.current = Date.now();
    activeSessionStartRef.current = Date.now();
    activeSessionSecondsRef.current = 0;

    const markInteraction = () => {
      lastInteractionRef.current = Date.now();
    };

    const lastRecordedVirtualSpaceRef = { current: '' };

    const resolveEffectiveSpace = (): { spaceId?: string; spaceTitle?: string } => {
      const ctx = getActiveTelemetrySpace();
      if (ctx.spaceId) return ctx;
      if (typeof window !== 'undefined' && window.location.pathname.startsWith('/calendar')) {
        if (lastRecordedVirtualSpaceRef.current !== '__calendar__') {
          lastRecordedVirtualSpaceRef.current = '__calendar__';
          recordSpaceEnter('__calendar__', '📅 יומן חכם');
        }
        return { spaceId: '__calendar__', spaceTitle: '📅 יומן חכם' };
      }
      lastRecordedVirtualSpaceRef.current = '';
      return {};
    };

    const commitElapsedIfActive = () => {
      const now = Date.now();
      const isVisible = document.visibilityState === 'visible';
      const isRecentlyActive = now - lastInteractionRef.current <= IDLE_TIMEOUT_MS;
      const rawElapsedSec = Math.round((now - lastTickRef.current) / 1000);
      lastTickRef.current = now;

      if (isVisible && isRecentlyActive && rawElapsedSec > 0) {
        // Clamp rather than dropping when mobile browsers throttle setInterval slightly past 60s
        const safeElapsed = Math.min(rawElapsedSec, 120);
        const { spaceId, spaceTitle } = resolveEffectiveSpace();
        addActiveSeconds(safeElapsed, spaceId, spaceTitle);
        activeSessionSecondsRef.current += safeElapsed;
      }
    };

    const flushSessionAndSync = () => {
      const now = Date.now();
      if (activeSessionSecondsRef.current >= 5) {
        const { spaceId, spaceTitle } = resolveEffectiveSpace();
        recordTelemetrySession({
          enteredAt: new Date(activeSessionStartRef.current).toISOString(),
          leftAt: new Date(now).toISOString(),
          durationSeconds: activeSessionSecondsRef.current,
          spaceId,
          spaceTitle,
        });
      }
      activeSessionSecondsRef.current = 0;
      activeSessionStartRef.current = now;

      if (user?.id) {
        lastFlushRef.current = now;
        flushTelemetryDeltaToFirestore(user.id).catch(() => {});
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        lastTickRef.current = Date.now();
        lastInteractionRef.current = Date.now();
        activeSessionStartRef.current = Date.now();
        activeSessionSecondsRef.current = 0;
      } else {
        commitElapsedIfActive();
        flushSessionAndSync();
      }
    };

    const handleManualSync = () => {
      commitElapsedIfActive();
      if (user?.id) {
        lastFlushRef.current = Date.now();
        flushTelemetryDeltaToFirestore(user.id).catch(() => {});
      }
    };

    window.addEventListener('pointerdown', markInteraction, { passive: true });
    window.addEventListener('keydown', markInteraction, { passive: true });
    window.addEventListener('touchstart', markInteraction, { passive: true });
    window.addEventListener('scroll', markInteraction, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('smartshare:sync_telemetry_request', handleManualSync);

    // First quick sync after 15s of real usage so short mobile/PWA visits always update lastActiveAt!
    const initialFlushTimeout = setTimeout(() => {
      commitElapsedIfActive();
      if (user?.id) {
        lastFlushRef.current = Date.now();
        flushTelemetryDeltaToFirestore(user.id).catch(() => {});
      }
    }, 15000);

    const interval = setInterval(() => {
      commitElapsedIfActive();
      const now = Date.now();
      if (user?.id && now - lastFlushRef.current >= FLUSH_INTERVAL_MS) {
        lastFlushRef.current = now;
        flushTelemetryDeltaToFirestore(user.id).catch(() => {});
      }
    }, 15000);

    return () => {
      clearTimeout(initialFlushTimeout);
      clearInterval(interval);
      window.removeEventListener('pointerdown', markInteraction);
      window.removeEventListener('keydown', markInteraction);
      window.removeEventListener('touchstart', markInteraction);
      window.removeEventListener('scroll', markInteraction);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('smartshare:sync_telemetry_request', handleManualSync);
      commitElapsedIfActive();
      flushSessionAndSync();
    };
  }, [currentSpaceId, user?.id]);
}
