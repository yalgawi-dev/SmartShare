'use client';

import { useCallback, useRef, useState } from 'react';
import { useHardwareBackStep } from './useHardwareBack';

/**
 * DRY Single Source of Truth (Rules 2 & 4):
 * Delegates tab-history stepping directly to the unified `useHardwareBackStep` LIFO stack
 * so Android Hardware Back, Apple iOS Swipe-Back, AND on-screen Space Back (`↩`)
 * ALWAYS step back 1 tab at a time with ZERO competing `popstate` listeners!
 */
export function useTabHistoryStack<T extends string>(
  initialTab: T,
  stateKey: string
): [T, (nextTab: T) => void] {
  const [tab, setTabState] = useState<T>(initialTab);
  const historyRef = useRef<T[]>([]);
  const [depth, setDepth] = useState(0);

  useHardwareBackStep(
    depth > 0 ? `${stateKey}:${depth}:${tab}` : null,
    () => {
      const prev = historyRef.current.pop();
      setDepth(historyRef.current.length);
      setTabState(prev ?? initialTab);
    },
    stateKey
  );

  const navigateTab = useCallback((nextTab: T) => {
    setTabState((prev) => {
      if (nextTab === prev) return prev;
      historyRef.current = [...historyRef.current.slice(-19), prev];
      setDepth(historyRef.current.length);
      return nextTab;
    });
  }, []);

  return [tab, navigateTab];
}
