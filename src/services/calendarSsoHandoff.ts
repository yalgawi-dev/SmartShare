'use client';

import { auth } from '@/lib/firebase';
import { CALENDAR_APP_ORIGIN, MAIN_APP_ORIGIN } from '@/constants/version';

/**
 * DRY Single Source of Truth:
 * Mints a short-lived (90s) AES-256-GCM SSO handoff code for the current Firebase user
 * so browser-to-browser or cross-origin handoffs require ZERO re-login / SMS.
 */
async function mintSsoHandoffCode(): Promise<string | null> {
  try {
    const currentUser = auth.currentUser;
    if (!currentUser || currentUser.isAnonymous) return null;
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/auth/handoff', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.code === 'string' ? data.code : null;
  } catch (err) {
    console.warn('[ssoHandoff] mint failed:', err);
    return null;
  }
}

/**
 * Samsung Internet's proprietary WebAPK server crashes ("Download failed") on POST multipart `share_target`,
 * whereas Google Chrome (pre-installed on every Android/Galaxy device) mints the FULL WebAPK with 100%
 * working external file sharing (WhatsApp/Gallery/PDF/CAD -> Share -> MySpace).
 *
 * This 1-tap helper hands off seamlessly from Samsung Internet -> Google Chrome on the official
 * production domain (`MAIN_APP_ORIGIN`) with an encrypted SSO code (zero re-login!) + `autoInstall=1`.
 * If Chrome is somehow unavailable on the device, `S.browser_fallback_url` returns gracefully to
 * `?samsungFallback=1` where direct Samsung Internet install succeeds via `/manifest-samsung.json`.
 */
export async function openMainAppInChromeWithSso(options?: {
  autoInstall?: boolean;
  path?: string;
}): Promise<void> {
  if (typeof window === 'undefined') return;

  const targetPath = options?.path || `${window.location.pathname}${window.location.search}`;
  const targetUrlObj = new URL(targetPath, MAIN_APP_ORIGIN);
  targetUrlObj.searchParams.delete('samsungFallback');
  if (options?.autoInstall !== false) {
    targetUrlObj.searchParams.set('autoInstall', '1');
  }

  const ssoCode = await mintSsoHandoffCode();
  if (ssoCode) {
    targetUrlObj.searchParams.set('sso', ssoCode);
  }

  const fallbackUrlObj = new URL(targetPath, MAIN_APP_ORIGIN);
  fallbackUrlObj.searchParams.delete('autoInstall');
  fallbackUrlObj.searchParams.delete('sso');
  fallbackUrlObj.searchParams.set('samsungFallback', '1');

  const bareUrl = targetUrlObj.toString().replace(/^https?:\/\//, '');
  const fallbackEncoded = encodeURIComponent(fallbackUrlObj.toString());
  window.location.href = `intent://${bareUrl}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.android.chrome;S.browser_fallback_url=${fallbackEncoded};end`;
}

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
  const ssoCode = await mintSsoHandoffCode();
  if (ssoCode) {
    targetUrl = `${CALENDAR_APP_ORIGIN}/?sso=${encodeURIComponent(ssoCode)}&setup=1`;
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
