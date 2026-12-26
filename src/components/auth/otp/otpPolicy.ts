import { Auth, RecaptchaVerifier } from 'firebase/auth';

/**
 * Single Source of Truth for SMS OTP behaviour across all phone-auth flows
 * (AuthWall, PhoneLoginFlow, PhoneLinkEnforcer).
 */

/**
 * Automatically detects the user's real browser environment so we never show
 * misleading "WhatsApp browser" warnings to users already in real Safari/Chrome!
 */
export function detectAuthBrowserEnv(): {
  isInAppBrowser: boolean;
  inAppName: string | null;
  isIos: boolean;
  isAndroid: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { isInAppBrowser: false, inAppName: null, isIos: false, isAndroid: false };
  }
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  if (/WhatsApp/i.test(ua)) return { isInAppBrowser: true, inAppName: 'WhatsApp', isIos, isAndroid };
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return { isInAppBrowser: true, inAppName: 'Facebook', isIos, isAndroid };
  if (/Instagram/i.test(ua)) return { isInAppBrowser: true, inAppName: 'Instagram', isIos, isAndroid };
  if (/TikTok|musical_ly|Line\/|Snapchat/i.test(ua)) {
    return { isInAppBrowser: true, inAppName: 'אפליקציה פנימית', isIos, isAndroid };
  }
  // iOS WebView (in-app browser inside WhatsApp/Telegram often omits "Safari/" from UA)
  const isIosWebView = isIos && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua) && !/CriOS|FxiOS/i.test(ua);
  if (isIosWebView) {
    return { isInAppBrowser: true, inAppName: 'דפדפן פנימי', isIos, isAndroid };
  }
  return { isInAppBrowser: false, inAppName: null, isIos, isAndroid };
}

/**
 * DRY Single Source of Truth: Creates a Firebase RecaptchaVerifier mounted inside a BRAND-NEW
 * child slot `<div id="recaptcha-slot-...">` inside `containerId`.
 * Eliminates the classic Google reCAPTCHA infinite loop
 * ("reCAPTCHA has already been rendered in this element") on retry after any SMS failure!
 * When `size === 'normal'`, explicitly calls `.render()` so the visible checkbox actually appears!
 */
export function createFreshRecaptchaVerifier(params: {
  auth: Auth;
  containerId: string;
  windowKey: string;
  size?: 'invisible' | 'normal';
  onSolved?: () => void;
  onExpired?: () => void;
}): RecaptchaVerifier | null {
  if (typeof window === 'undefined') return null;
  try {
    const win = window as any;
    if (win[params.windowKey]) {
      try {
        win[params.windowKey].clear();
      } catch {}
      win[params.windowKey] = null;
    }

    const host = document.getElementById(params.containerId);
    if (!host) return null;

    host.innerHTML = '';
    const slot = document.createElement('div');
    slot.id = `recaptcha-slot-${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    host.appendChild(slot);

    const resolvedSize = params.size || 'invisible';
    const verifier = new RecaptchaVerifier(params.auth, slot, {
      size: resolvedSize,
      callback: () => {
        params.onSolved?.();
      },
      'expired-callback': () => {
        params.onExpired?.();
      },
    });
    win[params.windowKey] = verifier;

    // CRITICAL: Firebase only paints a 'normal' checkbox when `.render()` is explicitly invoked!
    if (resolvedSize === 'normal') {
      void verifier.render().catch((renderErr) => {
        console.warn('[otpPolicy] normal reCAPTCHA render error:', renderErr);
      });
    }
    return verifier;
  } catch (e) {
    console.error('[otpPolicy] createFreshRecaptchaVerifier error:', e);
    return null;
  }
}

/**
 * ⚠️ DEV-PHASE SETTING (approved by user): no automatic verification.
 * The code is only filled into the field; the user presses "אימות קוד".
 * REMINDER: flip to `true` after development is finished (user request).
 */
export const OTP_AUTO_VERIFY = false;

export const OTP_LENGTH = 6;

/** Codes already rejected by Firebase in this session — never paste them again. */
const rejectedCodes = new Set<string>();

export const markOtpRejected = (code: string) => {
  if (code) rejectedCodes.add(code.trim());
};

export const isOtpRejected = (code: string) => rejectedCodes.has(code.trim());

export const sanitizeOtp = (value: string) => value.replace(/\D/g, '').slice(0, OTP_LENGTH);

/** Extracts an exact standalone 6-digit code from free text (e.g. a copied SMS). */
export const extractOtpFromText = (text: string): string | null => {
  const match = text.match(/(?:^|\D)(\d{6})(?!\d)/);
  return match ? match[1] : null;
};
