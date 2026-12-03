'use client';

import { auth } from '@/lib/firebase';
import { CALENDAR_APP_ORIGIN } from '@/constants/version';

/**
 * DRY Single Source of Truth:
 * Opens the dedicated Calendar PWA origin (`https://myspace-calendar.vercel.app`)
 * with:
 * - A 90-second AES-256-GCM SSO handoff code (`?sso=ho_...`) -> ZERO re-verification / SMS!
 * - `&setup=1` -> Immediately surfaces the platform-specific (Android vs Apple iOS)
 *   Home-Screen Icon Installer banner on arrival!
 *
 * iOS Safari Safe: pre-opens synchronously before `await fetch` (or navigates directly)
 * so Safari's async popup blocker NEVER silently eats the click (Rule 19).
 */
export async function openCalendarAppWithSso(options?: {
  sameTab?: boolean;
  isStandalone?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined') return;

  const ua = navigator.userAgent;
  const isAndroid = /Android/.test(ua);
  const isIOS = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
  const standalone =
    options?.isStandalone ??
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true);

  // On iOS / Desktop non-sameTab: open placeholder synchronously to preserve user gesture!
  let preOpenedWin: Window | null = null;
  if (!options?.sameTab && !(isAndroid && standalone)) {
    try {
      preOpenedWin = window.open('about:blank', '_blank');
    } catch {
      preOpenedWin = null;
    }
  }

  let targetUrl = `${CALENDAR_APP_ORIGIN}/?setup=1`;
  try {
    const currentUser = auth.currentUser;
    if (currentUser && !currentUser.isAnonymous) {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/auth/handoff', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.code) {
          targetUrl = `${CALENDAR_APP_ORIGIN}/?sso=${encodeURIComponent(data.code)}&setup=1`;
        }
      }
    }
  } catch (err) {
    console.warn('[calendarSsoHandoff] fallback to standard open:', err);
  }

  if (isAndroid && standalone) {
    const bareUrl = targetUrl.replace(/^https?:\/\//, '');
    window.location.href = `intent://${bareUrl}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.android.chrome;end`;
    return;
  }

  if (preOpenedWin && !preOpenedWin.closed) {
    preOpenedWin.location.href = targetUrl;
    return;
  }

  // On iOS standalone PWA (or if popup blocked): navigate directly so SFSafariViewController opens cleanly
  if (isIOS || options?.sameTab) {
    window.location.href = targetUrl;
    return;
  }

  window.open(targetUrl, '_blank', 'noopener,noreferrer');
}
