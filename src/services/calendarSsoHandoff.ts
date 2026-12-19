'use client';

import { auth } from '@/lib/firebase';
import { CALENDAR_APP_ORIGIN, MAIN_APP_ORIGIN } from '@/constants/version';

/**
 * In-memory pre-minted 90s SSO handoff cache so Android `intent://` handoffs
 * execute 100% SYNCHRONOUSLY inside the user's click gesture (ZERO `await` delay!).
 * Chromium's `ExternalNavigationHandler` requires active transient user activation
 * to break out of a WebAPK / Chrome Custom Tab into Full Google Chrome.
 */
let cachedSsoCode: string | null = null;
let cachedSsoUid: string | null = null;
let cachedSsoExpiresAt = 0;
let prefetchInFlight: Promise<string | null> | null = null;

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
 * Pre-mints a fresh 90-second SSO code in the background (cached for 50s)
 * so the subsequent click on "התקן אייקון יומן נפרד" or "התקן" fires synchronously!
 */
export function prefetchSsoHandoffCode(): void {
  if (typeof window === 'undefined') return;
  const uid = auth.currentUser?.uid || null;
  if (!uid || auth.currentUser?.isAnonymous) return;
  if (cachedSsoCode && cachedSsoUid === uid && Date.now() < cachedSsoExpiresAt) return;
  if (prefetchInFlight) return;

  prefetchInFlight = mintSsoHandoffCode()
    .then((code) => {
      if (code) {
        cachedSsoCode = code;
        cachedSsoUid = uid;
        cachedSsoExpiresAt = Date.now() + 50_000;
      }
      return code;
    })
    .finally(() => {
      prefetchInFlight = null;
    });
}

function consumeCachedSsoCode(): string | null {
  const uid = auth.currentUser?.uid || null;
  if (!uid || !cachedSsoCode || cachedSsoUid !== uid || Date.now() >= cachedSsoExpiresAt) {
    return null;
  }
  const code = cachedSsoCode;
  // Single-use code: clear immediately and refresh in background for any future tap
  cachedSsoCode = null;
  cachedSsoExpiresAt = 0;
  setTimeout(() => prefetchSsoHandoffCode(), 1500);
  return code;
}

/**
 * Builds an Android Intent URI that opens `targetUrl` in Full Google Chrome
 * (escaping Samsung Internet, WhatsApp WebView, and Chrome Custom Tabs)
 * with a safe `S.browser_fallback_url` in case Chrome isn't installed.
 */
export function buildChromeIntentUrl(targetUrl: string, fallbackUrl?: string): string {
  const bareUrl = targetUrl.replace(/^https?:\/\//, '');
  const fallbackEncoded = encodeURIComponent(fallbackUrl || targetUrl);
  return `intent://${bareUrl}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.android.chrome;S.browser_fallback_url=${fallbackEncoded};end`;
}

/**
 * Triggers an Android `intent://` navigation via a real synchronous anchor click
 * inside the active user gesture (highest compatibility with Chrome WebAPK & CCT).
 */
function launchAndroidIntentSync(intentUrl: string): void {
  try {
    const a = document.createElement('a');
    a.href = intentUrl;
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 500);
  } catch {
    window.location.href = intentUrl;
  }
}

/**
 * Hands off seamlessly from Samsung Internet / Android WebView -> Full Google Chrome
 * on the official production domain (`MAIN_APP_ORIGIN`) with an encrypted SSO code
 * (zero re-login!) + `autoInstall=1`.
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

  const fallbackUrlObj = new URL(targetPath, MAIN_APP_ORIGIN);
  fallbackUrlObj.searchParams.delete('autoInstall');
  fallbackUrlObj.searchParams.delete('sso');
  fallbackUrlObj.searchParams.set('samsungFallback', '1');

  // Prefer pre-minted cached SSO code for 100% SYNCHRONOUS user-gesture intent launch!
  const syncCode = consumeCachedSsoCode();
  if (syncCode) {
    targetUrlObj.searchParams.set('sso', syncCode);
    launchAndroidIntentSync(buildChromeIntentUrl(targetUrlObj.toString(), fallbackUrlObj.toString()));
    return;
  }

  const ssoCode = await mintSsoHandoffCode();
  if (ssoCode) {
    targetUrlObj.searchParams.set('sso', ssoCode);
  }
  launchAndroidIntentSync(buildChromeIntentUrl(targetUrlObj.toString(), fallbackUrlObj.toString()));
}

/**
 * DRY Single Source of Truth:
 * Opens the dedicated Calendar PWA origin (`https://myspace-calendar.vercel.app`)
 * with:
 * - A 90-second AES-256-GCM SSO handoff code (`?sso=ho_...`) -> ZERO re-verification / SMS!
 * - `&setup=1` -> Immediately surfaces the 1-Tap installer on arrival!
 *
 * Android Root-Cause Fix:
 * Uses the pre-minted SSO code to fire `intent://...package=com.android.chrome`
 * 100% SYNCHRONOUSLY inside the user click gesture (for ALL Android contexts —
 * Standalone PWA, Chrome Custom Tab, Samsung Internet, and WebView) so Full Chrome
 * launches cleanly and fires native 1-tap `beforeinstallprompt`!
 */
export async function openCalendarAppWithSso(options?: {
  sameTab?: boolean;
  isStandalone?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined') return;

  const ua = navigator.userAgent;
  const isAndroid = /Android/i.test(ua);
  const isIOS = (/iPad|iPhone|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1)) && !(window as any).MSStream;

  // Android: ALWAYS prefer synchronous 1-tap Full Chrome intent (breaks out of WebAPK, CCT, Samsung & WebView!)
  if (isAndroid) {
    const syncCode = consumeCachedSsoCode();
    if (syncCode) {
      const targetUrl = `${CALENDAR_APP_ORIGIN}/?sso=${encodeURIComponent(syncCode)}&setup=1`;
      launchAndroidIntentSync(buildChromeIntentUrl(targetUrl, targetUrl));
      return;
    }
    const asyncCode = await mintSsoHandoffCode();
    const targetUrl = asyncCode
      ? `${CALENDAR_APP_ORIGIN}/?sso=${encodeURIComponent(asyncCode)}&setup=1`
      : `${CALENDAR_APP_ORIGIN}/?setup=1`;
    launchAndroidIntentSync(buildChromeIntentUrl(targetUrl, targetUrl));
    return;
  }

  // On iOS / Desktop: pre-open placeholder synchronously to preserve user gesture!
  let preOpenedWin: Window | null = null;
  if (!options?.sameTab) {
    try {
      preOpenedWin = window.open('about:blank', '_blank');
    } catch {
      preOpenedWin = null;
    }
  }

  const syncCode = consumeCachedSsoCode();
  const ssoCode = syncCode || (await mintSsoHandoffCode());
  const targetUrl = ssoCode
    ? `${CALENDAR_APP_ORIGIN}/?sso=${encodeURIComponent(ssoCode)}&setup=1`
    : `${CALENDAR_APP_ORIGIN}/?setup=1`;

  if (preOpenedWin && !preOpenedWin.closed) {
    preOpenedWin.location.href = targetUrl;
    return;
  }

  if (isIOS || options?.sameTab) {
    window.location.href = targetUrl;
    return;
  }

  window.open(targetUrl, '_blank', 'noopener,noreferrer');
}
