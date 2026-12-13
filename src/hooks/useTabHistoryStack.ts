'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * DRY Single Source of Truth (Rules 2 & 4):
 * Syncs an in-page tab/view state with the browser's History API (`pushState` / `popstate`)
 * so Android Hardware Back and iOS Swipe-Back ALWAYS step back 1 view at a time
 * instead of abruptly exiting the entire Space to `/home`!
 */
export function useTabHistoryStack<T extends string>(
  initialTab: T,
  stateKey: string
): [T, (nextTab: T) => void] {
  const [tab, setTabState] = useState<T>(initialTab);
  const currentTabRef = useRef<T>(initialTab);
  currentTabRef.current = tab;

  // Stamp the initial history entry cleanly once without pushing an extra entry
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const existing = window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
      if (existing[stateKey] === undefined) {
        window.history.replaceState({ ...existing, [stateKey]: initialTab }, '', window.location.href);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = (e: PopStateEvent) => {
      const st = e.state && typeof e.state === 'object' ? e.state : null;
      const targetTab = (st?.[stateKey] as T | undefined) ?? initialTab;
      if (targetTab !== currentTabRef.current) {
        setTabState(targetTab);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [initialTab, stateKey]);

  const navigateTab = useCallback(
    (nextTab: T) => {
      if (nextTab === currentTabRef.current) return;
      setTabState(nextTab);
      if (typeof window !== 'undefined') {
        try {
          const existing = window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
          window.history.pushState({ ...existing, [stateKey]: nextTab }, '', window.location.href);
        } catch {}
      }
    },
    [stateKey]
  );

  return [tab, navigateTab];
}
