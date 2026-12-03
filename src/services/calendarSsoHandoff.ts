'use client';

import { auth } from '@/lib/firebase';
import { CALENDAR_APP_ORIGIN } from '@/constants/version';

/**
 * DRY Single Source of Truth:
 * Opens the dedicated Calendar PWA origin (`https://myspace-calendar.vercel.app`)
 * with an automatic 60-second single-use SSO handoff code so an already-verified
 * MySpace user is signed in immediately — ZERO second SMS / Google verification!
 */
export async function openCalendarAppWithSso(options?: {
  sameTab?: boolean;
  isStandalone?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined') return;

  let targetUrl = CALENDAR_APP_ORIGIN;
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
          targetUrl = `${CALENDAR_APP_ORIGIN}/?sso=${encodeURIComponent(data.code)}`;
        }
      }
    }
  } catch (err) {
    console.warn('[calendarSsoHandoff] fallback to standard open:', err);
  }

  const isAndroid = /Android/.test(navigator.userAgent);
  const standalone =
    options?.isStandalone ??
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true);

  if (isAndroid && standalone) {
    const bareUrl = targetUrl.replace(/^https?:\/\//, '');
    window.location.href = `intent://${bareUrl}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.android.chrome;end`;
    return;
  }

  if (options?.sameTab) {
    window.location.href = targetUrl;
    return;
  }

  window.open(targetUrl, '_blank', 'noopener,noreferrer');
}
