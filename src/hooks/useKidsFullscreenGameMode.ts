'use client';

import { useEffect } from 'react';

let activeFullscreenCount = 0;

function syncBodyFullscreenClass() {
  if (typeof document === 'undefined') return;
  if (activeFullscreenCount > 0) {
    document.body.classList.add('kids-game-fullscreen');
  } else {
    document.body.classList.remove('kids-game-fullscreen');
  }
}

/**
 * DRY ref-counted hook (Rules 2, 4, 6):
 * Automatically hides global floating overlays (such as the Dana AI orb) while any
 * fullscreen Kids Lobby or Game modal is open, without flicker across modal transitions.
 */
export function useKidsFullscreenGameMode(active = true): void {
  useEffect(() => {
    if (!active) return;
    activeFullscreenCount += 1;
    syncBodyFullscreenClass();
    return () => {
      activeFullscreenCount = Math.max(0, activeFullscreenCount - 1);
      syncBodyFullscreenClass();
    };
  }, [active]);
}
