/**
 * Single Source of Truth (DRY — Rules 2, 4, 7, 19, 22) for:
 * 1. Exhaustive OS + Browser + In-App WebView + iOS-version Detection
 * 2. Browser-Specific PWA Installation Guidance across:
 *    - GlobalPWAPrompt.tsx
 *    - InstallAppHeaderButton.tsx
 *    - app/calendar/page.tsx (Dedicated Calendar PWA Installer)
 *    - components/auth/otp/otpPolicy.ts (Auth/OTP in-app browser guard)
 */

export type PwaOS = 'android' | 'ios' | 'windows' | 'macos' | 'other';
export type PwaBrowser =
  | 'safari'
  | 'chrome'
  | 'edge'
  | 'firefox'
  | 'samsung'
  | 'opera'
  | 'brave'
  | 'duckduckgo'
  | 'google-app'
  | 'webview'
  | 'other';

export type IosSafariBarVariant = 'dots' | 'share' | 'whatsapp';

export interface PwaEnvironment {
  os: PwaOS;
  iosMajorVersion: number | null;
  browser: PwaBrowser;
  browserLabel: string;
  /** Exact host app name when running inside an in-app browser (e.g. 'WhatsApp', 'Instagram', 'אפליקציית Google') */
  inAppHost: string | null;
  isInAppBrowser: boolean;
  /** False when Apple/host blocks Add-to-Home-Screen inside this container (iOS WebViews, iOS Google App) */
  canInstallDirectly: boolean;
  isStandalone: boolean;
  /** True inside Capacitor / Android TWA native wrapper (Rule 22: hide web PWA install banners) */
  isNativeWrapper: boolean;
  supportsNativePrompt: boolean;
  isMobile: boolean;
  /** Smart initial Safari bar hint (e.g. 'whatsapp' if referrer is wa.me, 'dots' on iOS 26+, 'share' on older iOS) */
  defaultIosSafariBarVariant: IosSafariBarVariant;
}

export interface PwaInstallGuide {
  badge: string;
  title: string;
  steps: string[];
  note?: string;
}

export interface IosInteractiveStepContent {
  badge: string;
  text: string;
  voice: string;
  nextLabel: string;
}

export interface IosInteractiveInstallPlan {
  detectedBadge: string;
  /** True when the current container cannot install directly and MUST escape to Safari */
  requiresSafariEscape: boolean;
  /** True ONLY in real Safari (where Apple supports iOS 26 •••, classic ⬆️, or WhatsApp SFSafariViewController) */
  showSafariBarToggle: boolean;
  /** Show quick Copy-to-Safari fallback button inside Step 2 (or alternative browsers) */
  showCopyToSafariHelper: boolean;
  steps: Record<0 | 1 | 2 | 3, IosInteractiveStepContent>;
  helpLines: string[];
}

export function detectPwaEnvironment(): PwaEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      os: 'other',
      iosMajorVersion: null,
      browser: 'other',
      browserLabel: 'דפדפן',
      inAppHost: null,
      isInAppBrowser: false,
      canInstallDirectly: true,
      isStandalone: false,
      isNativeWrapper: false,
      supportsNativePrompt: false,
      isMobile: false,
      defaultIosSafariBarVariant: 'dots',
    };
  }

  const ua = navigator.userAgent || '';
  const ref = typeof document !== 'undefined' ? (document.referrer || '').toLowerCase() : '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  // 1. Accurate OS Detection (iPadOS 13+ reports Macintosh + maxTouchPoints > 1)
  const isIPhoneIPod = /iPhone|iPod/i.test(ua);
  const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  const isIOS = (isIPhoneIPod || isIPad) && !(window as any).MSStream;
  const isAndroid = /Android/i.test(ua);
  const isWindows = !isAndroid && !isIOS && /Windows/i.test(ua);
  const isMacOS = !isAndroid && !isIOS && /Macintosh|Mac OS X/i.test(ua);

  const iosVerMatch = isIOS ? ua.match(/OS (\d+)[._]/i) : null;
  const iosMajorVersion = iosVerMatch ? parseInt(iosVerMatch[1], 10) : null;

  const os: PwaOS = isIOS
    ? 'ios'
    : isAndroid
    ? 'android'
    : isWindows
    ? 'windows'
    : isMacOS
    ? 'macos'
    : 'other';

  // 2. Native App Wrapper Detection (Capacitor / Android TWA — Rule 22)
  const isNativeWrapper = Boolean(
    (window as any).Capacitor?.isNativePlatform?.() ||
      ref.startsWith('android-app://')
  );

  // 3. Explicit In-App Browser Host Identification (highest priority!)
  let inAppHost: string | null = null;
  if (/WhatsApp/i.test(ua)) inAppHost = 'WhatsApp';
  else if (/FBAN|FBAV|FB_IAB/i.test(ua)) inAppHost = 'Facebook';
  else if (/Instagram/i.test(ua)) inAppHost = 'Instagram';
  else if (/Telegram/i.test(ua)) inAppHost = 'Telegram';
  else if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) inAppHost = 'TikTok';
  else if (/Snapchat/i.test(ua)) inAppHost = 'Snapchat';
  else if (/LinkedInApp/i.test(ua)) inAppHost = 'LinkedIn';
  else if (/Line\//i.test(ua)) inAppHost = 'Line';
  else if (/Twitter/i.test(ua)) inAppHost = 'X (Twitter)';

  // Google Search App on iOS (`GSA/`) — very common on iPhones, CANNOT install PWAs!
  const isGoogleApp = /\bGSA\//i.test(ua);

  // Known standalone browsers (checked BEFORE generic WKWebView fallback)
  const isSamsung = /SamsungBrowser/i.test(ua);
  const isEdge = /EdgA\/|EdgiOS\/|Edg\//i.test(ua);
  const isOpera = /OPiOS\/|OPR\/|Opera/i.test(ua);
  const isFirefox = /FxiOS\/|Firefox\//i.test(ua);
  const isDuckDuckGo = /DuckDuckGo/i.test(ua);
  const isBrave = /Brave/i.test(ua) || Boolean((navigator as any).brave);
  const isCriOS = /CriOS\//i.test(ua);
  const isKnownThirdPartyBrowser =
    isSamsung || isEdge || isOpera || isFirefox || isDuckDuckGo || isBrave || isCriOS;

  // Generic WebViews:
  // - Android `; wv)` / `wv)`
  // - iOS WKWebView: contains `AppleWebKit` but omits `Safari/` AND is not a known 3rd-party iOS browser
  const isAndroidGenericWebView = isAndroid && /; wv\)|\bwv\)/i.test(ua);
  const isIosGenericWebView =
    isIOS && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua) && !isKnownThirdPartyBrowser && !isGoogleApp;

  const isWebView = Boolean(inAppHost) || isAndroidGenericWebView || isIosGenericWebView;
  const isChrome =
    !isWebView &&
    !isGoogleApp &&
    !isEdge &&
    !isSamsung &&
    !isOpera &&
    !isFirefox &&
    !isDuckDuckGo &&
    !isBrave &&
    (/Chrome\//i.test(ua) || isCriOS);
  const isSafari =
    !isWebView &&
    !isGoogleApp &&
    !isChrome &&
    !isEdge &&
    !isSamsung &&
    !isOpera &&
    !isFirefox &&
    !isDuckDuckGo &&
    !isBrave &&
    /Safari\//i.test(ua);

  let browser: PwaBrowser = 'other';
  let browserLabel = 'הדפדפן שלך';

  if (isGoogleApp) {
    browser = 'google-app';
    browserLabel = 'אפליקציית Google';
    inAppHost = 'אפליקציית Google';
  } else if (isWebView) {
    browser = 'webview';
    browserLabel = inAppHost ? `דפדפן פנימי (${inAppHost})` : 'דפדפן פנימי';
    if (!inAppHost) inAppHost = 'דפדפן פנימי';
  } else if (isSamsung) {
    browser = 'samsung';
    browserLabel = 'Samsung Internet';
  } else if (isEdge) {
    browser = 'edge';
    browserLabel = 'Microsoft Edge';
  } else if (isOpera) {
    browser = 'opera';
    browserLabel = 'Opera';
  } else if (isFirefox) {
    browser = 'firefox';
    browserLabel = 'Firefox';
  } else if (isDuckDuckGo) {
    browser = 'duckduckgo';
    browserLabel = 'DuckDuckGo';
  } else if (isBrave) {
    browser = 'brave';
    browserLabel = 'Brave';
  } else if (isChrome) {
    browser = 'chrome';
    browserLabel = 'Google Chrome';
  } else if (isSafari) {
    browser = 'safari';
    browserLabel = 'Safari';
  }

  const isInAppBrowser = browser === 'webview' || browser === 'google-app';
  const canInstallDirectly = isIOS ? !isInAppBrowser : !isWebView;

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true;

  // Only Chromium-family browsers on Android/Desktop fire `beforeinstallprompt`
  const supportsNativePrompt =
    !isIOS &&
    !isInAppBrowser &&
    (browser === 'chrome' || browser === 'edge' || browser === 'samsung' || browser === 'opera' || browser === 'brave');

  // Smart initial Safari toolbar assumption:
  // - If referrer hints WhatsApp -> 'whatsapp'
  // - If iOS 26+ (or modern iPhone 16/17 Pro 402px viewport where Apple freezes UA to 18_6) -> 'dots'
  // - Otherwise classic Safari (< iOS 26 on older iPhones) -> 'share'
  const isWhatsAppReferrer = ref.includes('whatsapp') || ref.includes('wa.me');
  const isLikelyModernIos26 =
    (iosMajorVersion !== null && iosMajorVersion >= 26) ||
    (isIOS && Math.min(window.screen?.width || 0, window.screen?.height || 0) >= 402);

  const defaultIosSafariBarVariant: IosSafariBarVariant = isWhatsAppReferrer
    ? 'whatsapp'
    : isLikelyModernIos26
    ? 'dots'
    : 'share';

  return {
    os,
    iosMajorVersion,
    browser,
    browserLabel,
    inAppHost,
    isInAppBrowser,
    canInstallDirectly,
    isStandalone,
    isNativeWrapper,
    supportsNativePrompt,
    isMobile: isAndroid || isIOS,
    defaultIosSafariBarVariant,
  };
}

/**
 * Single Source of Truth for the Interactive iOS Step Coach (`GlobalPWAPrompt.tsx`).
 * Guarantees every single iOS browser (Safari iOS 26, Safari Classic, Chrome, Edge, Firefox,
 * Opera, Brave, DuckDuckGo, Google App, and all In-App WebViews) gets exact, truthful steps!
 */
export function getIosInteractiveInstallPlan(
  env: PwaEnvironment,
  safariBarVariant: IosSafariBarVariant
): IosInteractiveInstallPlan {
  // Note: Apple intentionally freezes Safari's UA version (e.g. "OS 18_6" on iOS 26),
  // so we never print a misleading frozen iOS number in the badge (Rule 9: engineering truth).
  const versionSuffix = '';

  // Case 1: In-App WebViews & iOS Google Search App (CANNOT install directly — must open Safari!)
  if (!env.canInstallDirectly) {
    const host = env.inAppHost || 'אפליקציה פנימית';
    const isGoogle = env.browser === 'google-app';
    return {
      detectedBadge: `📲 זוהה: ${host}`,
      requiresSafariEscape: true,
      showSafariBarToggle: false,
      showCopyToSafariHelper: true,
      steps: {
        0: {
          badge: `📲 זוהה: ${host}`,
          text: `נפתחת כרגע בתוך ${host}, שם אפל חוסמת את כפתור ההתקנה. נעבור ל-Safari ב-2 שניות!`,
          voice: `שלום! נפתחת כרגע בתוך ${host}, שם אפל לא מאפשרת להתקין אפליקציות. בוא נעבור לספארי בשתי שניות.`,
          nextLabel: '✅ בוא נעבור ל-Safari',
        },
        1: {
          badge: 'שלב 1 מתוך 3',
          text: isGoogle
            ? 'באפליקציית Google אין כפתור התקנה ישירה. לחץ למטה על "העתק ל-Safari", פתח את Safari והדבק בשורת הכתובת.'
            : `לחץ על 🧭 (מצפן) או על ⋯ ← "פתח ב-Safari" — או לחץ כאן למטה על "העתק ל-Safari" והדבק בדפדפן Safari.`,
          voice: `העתק את הקישור בעזרת הכפתור למטה, פתח את דפדפן ספארי באייפון והדבק אותו בשורת הכתובת.`,
          nextLabel: '✅ פתחתי ב-Safari',
        },
        2: {
          badge: 'שלב 2 מתוך 3',
          text: 'ב-Safari: לחץ על ••• ← "שתף" ⬆️ (או ישירות על ⬆️) ← בחר ➕ "הוסף למסך הבית".',
          voice: 'בספארי לחץ על כפתור השיתוף או שלוש הנקודות, ואז בחר הוסף למסך הבית.',
          nextLabel: '✅ מצאתי, מה הלאה?',
        },
        3: {
          badge: 'שלב 3 ואחרון',
          text: 'לחץ על "הוסף" (Add) בפינה העליונה — והאפליקציה על מסך הבית שלך! 🎉',
          voice: 'לחץ על הוסף בפינה העליונה והאפליקציה מיד על מסך הבית שלך!',
          nextLabel: '🎉 הותקן, תודה!',
        },
      },
      helpLines: [
        `• אפל חוסמת התקנת אפליקציות בתוך ${host}.`,
        '• העתק את הקישור, פתח את אפליקציית Safari הכחולה באייפון, והדבק בשורת הכתובת.',
      ],
    };
  }

  // Case 2: Google Chrome on iOS (`CriOS`)
  if (env.browser === 'chrome') {
    return {
      detectedBadge: `📱 זוהה: Chrome באייפון`,
      requiresSafariEscape: false,
      showSafariBarToggle: false,
      showCopyToSafariHelper: true,
      steps: {
        0: {
          badge: '🤖 מדריך Chrome באייפון',
          text: 'זיהיתי שאתה ב-Google Chrome באייפון! ההתקנה לוקחת 10 שניות. נתחיל?',
          voice: 'שלום! זיהיתי שאתה בכרום באייפון. בוא נתקין את האפליקציה בשלושה צעדים קצרים.',
          nextLabel: '✅ כן, בוא נתחיל',
        },
        1: {
          badge: 'שלב 1 מתוך 3 • Chrome',
          text: 'לחץ על סמל השיתוף ⬆️ (ריבוע עם חץ למעלה) בצד שורת הכתובת למעלה ב-Chrome.',
          voice: 'שלב ראשון בכרום: לחץ על סמל השיתוף למעלה בצד שורת הכתובת.',
          nextLabel: '✅ לחצתי, המשך',
        },
        2: {
          badge: 'שלב 2 מתוך 3 • Chrome',
          text: 'גלול מעט למטה בחלונית השיתוף (או לחץ "עוד") ← בחר ➕ "הוסף למסך הבית" (Add to Home Screen).',
          voice: 'מצוין! גלול מעט למטה ובחר הוסף למסך הבית עם סימן פלוס.',
          nextLabel: '✅ מצאתי, מה הלאה?',
        },
        3: {
          badge: 'שלב 3 ואחרון',
          text: 'לחץ על "הוסף" (Add) בפינה העליונה — והאייקון של MySpace מופיע על מסך הבית! 🎉',
          voice: 'שלב אחרון: לחץ על הוסף בפינה העליונה והאפליקציה על מסך הבית שלך!',
          nextLabel: '🎉 הותקן, תודה!',
        },
      },
      helpLines: [
        '• ב-Chrome באייפון סמל השיתוף ⬆️ נמצא למעלה בשורת הכתובת (לא למטה).',
        '• אם לא מופיע "הוסף למסך הבית" ב-Chrome שלך, העתק את הקישור ופתח ב-Safari.',
      ],
    };
  }

  // Case 3: Microsoft Edge on iOS (`EdgiOS`)
  if (env.browser === 'edge') {
    return {
      detectedBadge: '📱 זוהה: Edge באייפון',
      requiresSafariEscape: false,
      showSafariBarToggle: false,
      showCopyToSafariHelper: true,
      steps: {
        0: {
          badge: '🤖 מדריך Edge באייפון',
          text: 'זיהיתי שאתה ב-Microsoft Edge באייפון! נתקין למסך הבית ב-3 צעדים?',
          voice: 'שלום! זיהיתי שאתה בדפדפן אדג׳ באייפון. בוא נתקין את האפליקציה בשלושה צעדים.',
          nextLabel: '✅ כן, בוא נתחיל',
        },
        1: {
          badge: 'שלב 1 מתוך 3 • Edge',
          text: 'לחץ על תפריט ≡ (3 קווים) בתחתית מסך Edge ← בחר "שתף" ⬆️ (Share).',
          voice: 'שלב ראשון: לחץ על תפריט שלושת הקווים למטה ובחר שתף.',
          nextLabel: '✅ לחצתי, המשך',
        },
        2: {
          badge: 'שלב 2 מתוך 3 • Edge',
          text: 'בתפריט השיתוף שנפתח גלול למטה (או לחץ "עוד") ← בחר ➕ "הוסף למסך הבית".',
          voice: 'שלב שני: גלול למטה ובחר הוסף למסך הבית.',
          nextLabel: '✅ מצאתי, מה הלאה?',
        },
        3: {
          badge: 'שלב 3 ואחרון',
          text: 'לחץ על "הוסף" (Add) בפינה העליונה — והאפליקציה על מסך הבית שלך! 🎉',
          voice: 'לחץ על הוסף בפינה העליונה והאפליקציה על מסך הבית שלך!',
          nextLabel: '🎉 הותקן, תודה!',
        },
      },
      helpLines: [
        '• ב-Edge באייפון כפתור השיתוף נמצא בתוך תפריט ≡ למטה.',
        '• תמיד ניתן גם להעתיק את הקישור ולהתקין דרך Safari.',
      ],
    };
  }

  // Case 4: Firefox on iOS (`FxiOS`)
  if (env.browser === 'firefox') {
    return {
      detectedBadge: '📱 זוהה: Firefox באייפון',
      requiresSafariEscape: false,
      showSafariBarToggle: false,
      showCopyToSafariHelper: true,
      steps: {
        0: {
          badge: '🤖 מדריך Firefox באייפון',
          text: 'זיהיתי שאתה ב-Firefox באייפון! נתקין את האפליקציה ב-3 צעדים?',
          voice: 'שלום! זיהיתי שאתה בפיירפוקס באייפון. בוא נתקין את האפליקציה.',
          nextLabel: '✅ כן, בוא נתחיל',
        },
        1: {
          badge: 'שלב 1 מתוך 3 • Firefox',
          text: 'לחץ על תפריט ☰ (או סמל השיתוף ⬆️) בסרגל התחתון של Firefox ← בחר "שתף" (Share).',
          voice: 'שלב ראשון בפיירפוקס: לחץ על כפתור התפריט למטה ובחר שתף.',
          nextLabel: '✅ לחצתי, המשך',
        },
        2: {
          badge: 'שלב 2 מתוך 3 • Firefox',
          text: 'בתפריט השיתוף גלול למטה ← בחר ➕ "הוסף למסך הבית" (Add to Home Screen).',
          voice: 'גלול למטה ובחר הוסף למסך הבית.',
          nextLabel: '✅ מצאתי, מה הלאה?',
        },
        3: {
          badge: 'שלב 3 ואחרון',
          text: 'לחץ על "הוסף" (Add) בפינה העליונה — והאפליקציה על מסך הבית שלך! 🎉',
          voice: 'לחץ על הוסף בפינה העליונה והאפליקציה על מסך הבית שלך!',
          nextLabel: '🎉 הותקן, תודה!',
        },
      },
      helpLines: [
        '• אם ב-Firefox שלך לא מופיעה אפשרות "הוסף למסך הבית", העתק את הקישור ופתח ב-Safari.',
      ],
    };
  }

  // Case 5: Opera / Brave / DuckDuckGo / Other iOS browsers
  if (env.browser === 'opera' || env.browser === 'brave' || env.browser === 'duckduckgo' || env.browser === 'other') {
    const bName = env.browserLabel;
    return {
      detectedBadge: `📱 זוהה: ${bName} באייפון`,
      requiresSafariEscape: false,
      showSafariBarToggle: false,
      showCopyToSafariHelper: true,
      steps: {
        0: {
          badge: `🤖 מדריך ${bName}`,
          text: `זיהיתי שאתה בדפדפן ${bName} באייפון. בוא נתקין את MySpace למסך הבית!`,
          voice: `שלום! זיהיתי שאתה בדפדפן ${bName} באייפון. בוא נתקין את האפליקציה למסך הבית.`,
          nextLabel: '✅ כן, בוא נתחיל',
        },
        1: {
          badge: `שלב 1 מתוך 3 • ${bName}`,
          text: `לחץ על כפתור התפריט (⋯ / ≡) או סמל השיתוף ⬆️ ב-${bName} ← בחר "שתף" (Share).`,
          voice: `לחץ על כפתור התפריט או השיתוף בדפדפן ${bName}, ובחר שתף.`,
          nextLabel: '✅ לחצתי, המשך',
        },
        2: {
          badge: `שלב 2 מתוך 3 • ${bName}`,
          text: 'גלול למטה ובחר ➕ "הוסף למסך הבית" (אם האפשרות לא קיימת בדפדפן זה — העתק את הקישור ל-Safari למטה).',
          voice: 'גלול למטה ובחר הוסף למסך הבית. אם האפשרות לא מופיעה, העתק את הקישור ופתח בספארי.',
          nextLabel: '✅ מצאתי, מה הלאה?',
        },
        3: {
          badge: 'שלב 3 ואחרון',
          text: 'לחץ על "הוסף" (Add) בפינה העליונה — והאפליקציה על מסך הבית שלך! 🎉',
          voice: 'לחץ על הוסף בפינה העליונה והאפליקציה על מסך הבית שלך!',
          nextLabel: '🎉 הותקן, תודה!',
        },
      },
      helpLines: [
        `• חלק מדפדפני צד-שלישי באייפון (${bName}) מסתירים את "הוסף למסך הבית".`,
        '• הדרך הכי בטוחה תמיד: לחץ על "העתק ל-Safari" ופתח בדפדפן Safari.',
      ],
    };
  }

  // Case 6: Real Apple Safari on iOS (supports iOS 26 Page Menu `≡` / `•••`, Classic `⬆️`, and WhatsApp SFSafariViewController!)
  const step1Text =
    safariBarVariant === 'dots'
      ? 'לחץ על ≡ (3 קווים בתוך שורת הכתובת למטה) או על ••• ← בחר "שתף" ⬆️.'
      : safariBarVariant === 'share'
      ? 'לחץ על סמל השיתוף ⬆️ (ריבוע עם חץ למעלה) בסרגל של Safari.'
      : 'נפתחת מתוך וואטסאפ (שם אפל חוסמת התקנה). לחץ על 🧭 בפינה לפתיחה ב-Safari, או העתק את הקישור והדבק ב-Safari:';

  const step1Voice =
    safariBarVariant === 'dots'
      ? 'שלב ראשון בספארי: לחץ על כפתור שלושת הקווים בתוך שורת הכתובת למטה, או על שלוש הנקודות, ואז בחר שתף.'
      : safariBarVariant === 'share'
      ? 'שלב ראשון בספארי: לחץ על סמל השיתוף, ריבוע עם חץ למעלה, בסרגל של ספארי.'
      : 'נראה שנפתחת מתוך וואטסאפ. לחץ על סמל המצפן בפינה כדי לפתוח בספארי, או העתק את הקישור והדבק בספארי.';

  return {
    detectedBadge: `📱 זוהה: Safari באייפון${versionSuffix}`,
    requiresSafariEscape: false,
    showSafariBarToggle: true,
    showCopyToSafariHelper: safariBarVariant === 'whatsapp',
    steps: {
      0: {
        badge: `🤖 מדריך Safari באייפון`,
        text: 'שלום! זיהיתי שאתה ב-Safari באייפון. רוצה שאלווה אותך שלב אחרי שלב בהתקנה?',
        voice: 'שלום! זיהיתי שאתה בספארי באייפון. האם תרצה שאלווה אותך שלב אחרי שלב בהתקנה?',
        nextLabel: '✅ כן, בוא נתחיל',
      },
      1: {
        badge: 'שלב 1 מתוך 3 • Safari',
        text: step1Text,
        voice: step1Voice,
        nextLabel: safariBarVariant === 'whatsapp' ? '✅ פתחתי ב-Safari, המשך' : '✅ לחצתי, המשך',
      },
      2: {
        badge: 'שלב 2 מתוך 3 • Safari',
        text: 'בתפריט השיתוף שנפתח: לחץ על "עוד" (•••) או גלול מעט למטה ← בחר ➕ "הוסף למסך הבית" (Add to Home Screen).',
        voice: 'מצוין! שלב שני: בתפריט השיתוף שנפתח, לחץ על עוד או גלול מעט למטה ובחר הוסף למסך הבית עם סימן פלוס.',
        nextLabel: '✅ מצאתי, מה הלאה?',
      },
      3: {
        badge: 'שלב 3 ואחרון',
        text: 'מעולה! במסך שנפתח לחץ על "הוסף" (Add) בפינה העליונה — והאפליקציה על מסך הבית שלך! 🎉',
        voice: 'אתה בשלב האחרון! במסך שנפתח עכשיו, לחץ על הכפתור הכחול הוסף בפינה העליונה — והאפליקציה תופיע מיד על מסך הבית שלך!',
        nextLabel: '🎉 הותקן, תודה!',
      },
    },
    helpLines: [
      '• באייפון חדש (iOS 26): לחץ על ≡ (3 קווים בתוך שורת הכתובת) או ••• ← שתף ⬆️ ← עוד ← הוסף למסך הבית.',
      '• ב-Safari קלאסי: לחץ ישירות על ⬆️ למטה ← גלול ← הוסף למסך הבית.',
      '• טיפ מהיר: ניתן גם ללחוץ לחיצה ארוכה על שורת הכתובת או לשלוח 📸 צילום מסך לזיהוי מיידי!',
    ],
  };
}

export function getInstallFallbackGuide(env: PwaEnvironment, appName = 'MySpace'): PwaInstallGuide {
  // 1. Apple iOS / iPadOS (Rule 19: exact browser-tailored visual guidance)
  if (env.os === 'ios') {
    if (env.browser === 'google-app') {
      return {
        badge: '📱 אייפון — אפליקציית Google',
        title: `התקנת ${appName} דרך Safari`,
        steps: [
          'באפליקציית Google באייפון אפל אינה מאפשרת התקנה ישירה למסך הבית.',
          'לחץ על ••• ← ״פתח ב-Safari״ (או העתק את הכתובת והדבק בדפדפן Safari).',
          'ב-Safari לחץ על ••• ← ״שתף״ ⬆️ (או ⬆️) ← ״הוסף למסך הבית״ ← ״הוסף״.',
        ],
      };
    }
    if (env.browser === 'webview') {
      const host = env.inAppHost || 'דפדפן פנימי';
      return {
        badge: `📱 אייפון — ${host}`,
        title: `התקנת ${appName} באייפון`,
        steps: [
          `בתוך ${host} אפל חוסמת התקנה ישירה. לחץ על 🧭 (מצפן) או ⋯ ← ״פתח ב-Safari״.`,
          'ב-Safari לחץ על ••• ← ״שתף״ ⬆️ (או ישירות על ⬆️).',
          'בחר ״עוד״ / גלול למטה ← ➕ ״הוסף למסך הבית״ ← ״הוסף״.',
        ],
      };
    }
    if (env.browser === 'chrome') {
      return {
        badge: '📱 אייפון / אייפד — Google Chrome',
        title: `הוספת ${appName} למסך הבית`,
        steps: [
          'לחץ על סמל השיתוף ⬆️ למעלה בצד שורת הכתובת של Chrome.',
          'גלול מעט ובחר ➕ ״הוסף למסך הבית״ (Add to Home Screen).',
          'לחץ ״הוסף״ בפינה העליונה — והאייקון יופיע במסך הבית.',
        ],
      };
    }
    if (env.browser === 'edge') {
      return {
        badge: '📱 אייפון / אייפד — Microsoft Edge',
        title: `הוספת ${appName} למסך הבית`,
        steps: [
          'לחץ על תפריט ≡ בתחתית מסך Edge ← ״שתף״ ⬆️ (Share).',
          'גלול מעט ובחר ➕ ״הוסף למסך הבית״ (Add to Home Screen) ← ״הוסף״.',
        ],
      };
    }
    if (env.browser === 'firefox') {
      return {
        badge: '📱 אייפון / אייפד — Firefox',
        title: `הוספת ${appName} למסך הבית`,
        steps: [
          'לחץ על תפריט ☰ בתחתית המסך ← ״שתף״ (Share).',
          'בחר ➕ ״הוסף למסך הבית״ ← ״הוסף״.',
        ],
        note: 'לחוויה הטובה ביותר באייפון (כולל התראות) מומלץ להתקין מדפדפן Safari.',
      };
    }
    if (env.browser === 'opera' || env.browser === 'brave' || env.browser === 'duckduckgo') {
      return {
        badge: `📱 אייפון — ${env.browserLabel}`,
        title: `הוספת ${appName} למסך הבית`,
        steps: [
          `לחץ על התפריט (⋯ / ≡) ב-${env.browserLabel} ← ״שתף״ ⬆️.`,
          'בחר ➕ ״הוסף למסך הבית״ ← ״הוסף״.',
        ],
        note: `אם ${env.browserLabel} אינו מציג ״הוסף למסך הבית״, העתק את הקישור ופתח ב-Safari.`,
      };
    }
    // Default iOS Safari (supports iOS 26 Page Menu `≡` / `•••` AND classic Safari Share `⬆️`)
    return {
      badge: '📱 אייפון / אייפד — Safari',
      title: `הוספת ${appName} למסך הבית`,
      steps: [
        'בסרגל של Safari למטה: לחץ על ≡ (3 קווים בתוך שורת הכתובת) או ••• ← ״שתף״ ⬆️ — או ישירות על ⬆️ אם הוא גלוי אצלך.',
        'בתפריט שנפתח לחץ על ״עוד״ (או גלול למטה) ובחר ➕ ״הוסף למסך הבית״ (Add to Home Screen).',
        'לחץ על ״הוסף״ (Add) בפינה העליונה — והאייקון יופיע במסך הבית.',
      ],
      note: 'נפתחת מקישור בוואטסאפ? לחץ קודם על 🧭 בפינת המסך כדי לעבור ל-Safari.',
    };
  }

  // 2. Android (Rule 19: only shown when native 1-tap `prompt()` wasn't fired by browser)
  if (env.os === 'android') {
    if (env.browser === 'webview' || env.browser === 'google-app') {
      return {
        badge: `🤖 אנדרואיד — ${env.inAppHost || 'דפדפן פנימי'}`,
        title: `להתקנת ${appName} נפתח ב-Chrome`,
        steps: [
          'לחץ על כפתור ״פתח ב-Chrome להתקנה״ (או על ⋮ למעלה ← ״פתח ב-Chrome״).',
          'מיד עם הפתיחה ב-Chrome תקפוץ התקנה בקליק אחד.',
        ],
      };
    }
    if (env.browser === 'samsung') {
      return {
        badge: '🤖 Samsung Internet',
        title: `הוספת ${appName} למסך הבית`,
        steps: [
          'לחץ על כפתור התפריט ≡ (3 קווים) בפינה התחתונה של המסך.',
          'בחר ״הוסף עמוד אל״ (Add page to) ← ״מסך הבית״ (Home screen).',
        ],
        note: 'אם האייקון כבר מותקן על מסך הבית שלך, ניתן פשוט לפתוח אותו ישירות משם.',
      };
    }
    if (env.browser === 'edge') {
      return {
        badge: '🤖 Microsoft Edge (אנדרואיד)',
        title: `התקנת ${appName} ב-Edge`,
        steps: [
          'לחץ על כפתור התפריט ≡ בתחתית המסך.',
          'בחר ״הוסף לטלפון״ (Add to phone) ← ״התקן״.',
        ],
        note: 'אם האייקון כבר מותקן על מסך הבית שלך, Edge לא יקפיץ התקנה מחדש — ניתן לפתוח אותו ישירות מהמסך.',
      };
    }
    if (env.browser === 'firefox') {
      return {
        badge: '🤖 Firefox (אנדרואיד)',
        title: `התקנת ${appName} ב-Firefox`,
        steps: [
          'לחץ על תפריט ⋮ (3 נקודות) בשורת הכתובת.',
          'בחר ״התקן״ (Install) או ״הוסף למסך הבית״.',
        ],
      };
    }
    if (env.browser === 'opera') {
      return {
        badge: '🤖 Opera (אנדרואיד)',
        title: `התקנת ${appName} ב-Opera`,
        steps: [
          'לחץ על תפריט ⋮ בפינה העליונה של Opera.',
          'בחר ״הוסף למסך הבית״ (Add to Home screen) ← ״הוסף״.',
        ],
      };
    }
    if (env.browser === 'brave' || env.browser === 'duckduckgo') {
      return {
        badge: `🤖 ${env.browserLabel} (אנדרואיד)`,
        title: `התקנת ${appName} ב-${env.browserLabel}`,
        steps: [
          `לחץ על תפריט ⋮ ב-${env.browserLabel}.`,
          'בחר ״התקן אפליקציה״ או ״הוסף למסך הבית״.',
        ],
      };
    }
    // Default Android Chrome / other (matches Chrome 125+ real Hebrew menu label!)
    return {
      badge: `🤖 אנדרואיד — ${env.browserLabel}`,
      title: `התקנת ${appName} למסך הבית`,
      steps: [
        'לחץ על תפריט ⋮ (3 נקודות למעלה).',
        'בחר ״התקנה ויצירת קיצור דרך״ (או ״הוסף למסך הבית״) ← ״התקן״.',
      ],
      note: 'טיפ: אם האפליקציה כבר הותקנה בעבר, בדוק אם האייקון כבר קיים במסך הבית או במגירת האפליקציות.',
    };
  }

  // 3. Desktop (Windows / macOS)
  if (env.os === 'macos' && env.browser === 'safari') {
    return {
      badge: '💻 Mac — Safari',
      title: `הוספת ${appName} ל-Dock`,
      steps: [
        'לחץ על כפתור השיתוף ⬆️ בסרגל העליון של Safari (או File בתפריט).',
        'בחר ״Add to Dock״ (הוסף ל-Dock) ← ״Add״.',
      ],
    };
  }

  if (env.browser === 'edge') {
    return {
      badge: '💻 מחשב — Microsoft Edge',
      title: `התקנת ${appName} כאפליקציה`,
      steps: [
        'לחץ על סמל ההתקנה (ריבוע עם +) בצד שורת הכתובת למעלה.',
        'או לחץ על תפריט ⋯ ← ״אפליקציות״ (Apps) ← ״התקן אתר זה כאפליקציה״.',
      ],
    };
  }

  return {
    badge: `💻 מחשב — ${env.browserLabel}`,
    title: `התקנת ${appName} כאפליקציה`,
    steps: [
      'לחץ על סמל ההתקנה (מסך עם חץ ⬇️) בצד שורת הכתובת למעלה.',
      'או לחץ על תפריט ⋮ ← ״שמור ושתף״ ← ״התקן אפליקציה״.',
    ],
    note: 'אם האפליקציה כבר מותקנת במחשב, ניתן לפתוח אותה ישירות משולחן העבודה או מתפריט ההתחל.',
  };
}
