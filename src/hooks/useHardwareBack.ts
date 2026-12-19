'use client';

import { useEffect, useRef, useState } from 'react';

interface StackEntry {
  id: string;
  keyTag: string;
  onBack: () => void;
}

// Single Global LIFO Stack for BOTH Apple (iOS) & Android / Galaxy Step-Back Navigation (Single Source of Truth).
// Guarantees that pressing Hardware Back, iOS Edge-Swipe Back, OR any on-screen Space Back button (`↩`)
// ALWAYS pops ONLY the single topmost overlay, viewer, drawer, modal, nested folder, or tab —
// NEVER skipping multiple layers or jumping abruptly to `/` (Main Dashboard)!
const hardwareBackStack: StackEntry[] = [];
const stackListeners = new Set<() => void>();
let globalListenerAttached = false;
let ignoreNextPopCount = 0;
let seqCounter = 0;

function notifyStackListeners(): void {
  stackListeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

function ensureGlobalPopStateListener(): void {
  if (typeof window === 'undefined' || globalListenerAttached) return;
  globalListenerAttached = true;

  window.addEventListener('popstate', () => {
    if (ignoreNextPopCount > 0) {
      ignoreNextPopCount--;
      return;
    }
    const top = hardwareBackStack.pop();
    if (top) {
      notifyStackListeners();
      try {
        top.onBack();
      } catch (err) {
        console.warn('[useHardwareBack] onBack error:', err);
      }
    }
  });
}

function pushStackEntry(entry: StackEntry): void {
  if (typeof window === 'undefined') return;
  ensureGlobalPopStateListener();
  hardwareBackStack.push(entry);
  notifyStackListeners();
  try {
    window.history.pushState(
      { ...(window.history.state || {}), __hwBackId: entry.id, __hwBackTag: entry.keyTag },
      ''
    );
  } catch (_) {}
}

function removeStackEntry(id: string): void {
  if (typeof window === 'undefined') return;
  const idx = hardwareBackStack.findIndex((e) => e.id === id);
  if (idx === -1) return;

  const isTop = idx === hardwareBackStack.length - 1;
  hardwareBackStack.splice(idx, 1);
  notifyStackListeners();

  // If closed via UI button (✕) while at the top of history, cleanly pop the dummy history entry
  // without triggering any other hardware-back handler.
  if (isTop && window.history.state?.__hwBackId === id) {
    ignoreNextPopCount++;
    try {
      window.history.back();
    } catch (_) {
      ignoreNextPopCount = Math.max(0, ignoreNextPopCount - 1);
    }
  }
}

/**
 * Reactive hook telling any Space Header whether there is at least 1 in-space step
 * (open modal, nested folder, shelf, or visited sub-tab) to step back through before exiting the Space.
 */
export function useCanStepBack(): boolean {
  const [canStep, setCanStep] = useState<boolean>(() => hardwareBackStack.length > 0);
  useEffect(() => {
    setCanStep(hardwareBackStack.length > 0);
    const onUpdate = () => setCanStep(hardwareBackStack.length > 0);
    stackListeners.add(onUpdate);
    return () => {
      stackListeners.delete(onUpdate);
    };
  }, []);
  return canStep;
}

/**
 * Programmatically triggers EXACTLY ONE step back on the global LIFO navigation stack
 * (identical behavior on Apple iOS, Android, and Desktop!).
 * Returns `true` if an in-space modal, folder, shelf, or tab stepped back 1 level,
 * or `false` if already at the root of the current page.
 */
export function triggerSingleStepBack(): boolean {
  if (typeof window === 'undefined') return false;

  if (hardwareBackStack.length > 0) {
    const top = hardwareBackStack.pop()!;
    notifyStackListeners();
    if (window.history.state?.__hwBackId === top.id) {
      ignoreNextPopCount++;
      try {
        window.history.back();
      } catch (_) {
        ignoreNextPopCount = Math.max(0, ignoreNextPopCount - 1);
      }
    }
    try {
      top.onBack();
    } catch (err) {
      console.warn('[useHardwareBack] triggerSingleStepBack error:', err);
    }
    return true;
  }

  // Fallback for any legacy listener registered on `smartshare:navigate_back_one_step`
  const stepEvent = new CustomEvent('smartshare:navigate_back_one_step', {
    detail: { handled: false },
  });
  window.dispatchEvent(stepEvent);
  return Boolean((stepEvent as any).detail?.handled);
}

/**
 * Clears all tracked hardware-back entries WITHOUT calling `window.history.back()`.
 * MUST be called before programmatic route navigation (`router.push`) from inside an open
 * modal/drawer (such as Dana's `navigate_to_space`), otherwise closing/unmounting the drawer
 * calls `window.history.back()` and cancels the navigation!
 */
export function clearHardwareBackBeforeNavigation(): void {
  hardwareBackStack.length = 0;
  notifyStackListeners();
}

/**
 * Boolean overlay hook: pushes 1 step onto the global LIFO Hardware Back stack
 * when `isOpen` becomes true, and pops cleanly on Apple/Android Back or UI close.
 */
export function useHardwareBack(isOpen: boolean, onBack: () => void, keyTag = 'overlay'): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const activeIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (isOpen && !activeIdRef.current) {
      const id = `hwb_${keyTag}_${++seqCounter}_${Date.now()}`;
      activeIdRef.current = id;
      pushStackEntry({
        id,
        keyTag,
        onBack: () => {
          activeIdRef.current = null;
          onBackRef.current();
        },
      });
    } else if (!isOpen && activeIdRef.current) {
      const id = activeIdRef.current;
      activeIdRef.current = null;
      removeStackEntry(id);
    }
  }, [isOpen, keyTag]);

  useEffect(() => {
    return () => {
      if (activeIdRef.current) {
        const id = activeIdRef.current;
        activeIdRef.current = null;
        removeStackEntry(id);
      }
    };
  }, []);
}

/**
 * Multi-level drill-down hook (e.g., Tab -> Shelf -> Folder -> Child Folder -> Grandchild Folder).
 * Pass a non-null `stepKey` whenever the user is deeper than root (e.g. `"shelf1::folder2"`),
 * or `null` when at root. Each deeper navigation pushes a new entry on the global LIFO stack,
 * so pressing Back steps back ONE level at a time even when viewers/modals open on top.
 */
export function useHardwareBackStep(
  stepKey: string | null,
  onBack: () => void,
  keyTag = 'nav-step'
): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const stepEntriesRef = useRef<Array<{ id: string; key: string }>>([]);
  const lastStepKeyRef = useRef<string | null>(null);
  const poppedByHardwareRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (poppedByHardwareRef.current) {
      poppedByHardwareRef.current = false;
      lastStepKeyRef.current = stepKey;
      if (!stepKey) {
        while (stepEntriesRef.current.length > 0) {
          const old = stepEntriesRef.current.pop()!;
          removeStackEntry(old.id);
        }
      }
      return;
    }

    if (!stepKey) {
      lastStepKeyRef.current = null;
      while (stepEntriesRef.current.length > 0) {
        const old = stepEntriesRef.current.pop()!;
        removeStackEntry(old.id);
      }
      return;
    }

    if (stepKey !== lastStepKeyRef.current) {
      lastStepKeyRef.current = stepKey;
      const existingIdx = stepEntriesRef.current.findIndex((e) => e.key === stepKey);
      if (existingIdx !== -1) {
        while (stepEntriesRef.current.length > existingIdx + 1) {
          const popped = stepEntriesRef.current.pop()!;
          removeStackEntry(popped.id);
        }
        return;
      }

      const id = `hwb_${keyTag}_${++seqCounter}_${Date.now()}`;
      stepEntriesRef.current.push({ id, key: stepKey });
      pushStackEntry({
        id,
        keyTag,
        onBack: () => {
          poppedByHardwareRef.current = true;
          const idx = stepEntriesRef.current.findIndex((e) => e.id === id);
          if (idx !== -1) stepEntriesRef.current.splice(idx, 1);
          onBackRef.current();
        },
      });
    }
  }, [stepKey, keyTag]);

  useEffect(() => {
    return () => {
      while (stepEntriesRef.current.length > 0) {
        const old = stepEntriesRef.current.pop()!;
        removeStackEntry(old.id);
      }
    };
  }, []);
}
