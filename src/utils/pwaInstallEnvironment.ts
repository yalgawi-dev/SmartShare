/**
 * Single Source of Truth (DRY — Rules 2, 4, 19, 22) for PWA Install Environment Detection
 * and Browser/OS-Specific Installation Guidance across:
 * - GlobalPWAPrompt.tsx
 * - InstallAppHeaderButton.tsx
 * - app/calendar/page.tsx (Dedicated Calendar PWA Installer)
 */

export type PwaOS = 'android' | 'ios' | 'windows' | 'macos' | 'other';
export type PwaBrowser = 'chrome' | 'edge' | 'samsung' | 'firefox' | 'safari' | 'webview' | 'other';

export interface PwaEnvironment {
  os: PwaOS;
  browser: PwaBrowser;
  browserLabel: string;
  isStandalone: boolean;
  supportsNativePrompt: boolean;
  isMobile: boolean;
}

export interface PwaInstallGuide {
  badge: string;
  title: string;
  steps: string[];
  note?: string;
}

export function detectPwaEnvironment(): PwaEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      os: 'other',
      browser: 'other',
      browserLabel: 'דפדפן',
      isStandalone: false,
      supportsNativePrompt: false,
      isMobile: false,
    };
  }

  const ua = navigator.userAgent || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  // Accurate iOS / iPadOS detection (iPadOS 13+ reports Macintosh + maxTouchPoints > 1)
  const isIPhoneIPod = /iPhone|iPod/i.test(ua);
  const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  const isIOS = (isIPhoneIPod || isIPad) && !(window as any).MSStream;
  const isAndroid = /Android/i.test(ua);
  const isWindows = !isAndroid && !isIOS && /Windows/i.test(ua);
  const isMacOS = !isAndroid && !isIOS && /Macintosh|Mac OS X/i.test(ua);

  const os: PwaOS = isIOS
    ? 'ios'
    : isAndroid
    ? 'android'
    : isWindows
    ? 'windows'
    : isMacOS
    ? 'macos'
    : 'other';

  const isWebView =
    /WhatsApp|FBAN|FBAV|Instagram|Line\/|Telegram|TikTok|Snapchat/i.test(ua) ||
    (isAndroid && /; wv\)|\bwv\)/i.test(ua));
  const isSamsung = /SamsungBrowser/i.test(ua);
  const isEdge = /EdgA\/|EdgiOS\/|Edg\//i.test(ua);
  const isFirefox = /FxiOS\/|Firefox\//i.test(ua);
  const isCriOS = /CriOS\//i.test(ua);
  const isChrome = !isEdge && !isSamsung && !isFirefox && !isWebView && (/Chrome\//i.test(ua) || isCriOS);
  const isSafari = !isChrome && !isEdge && !isFirefox && !isSamsung && !isWebView && /Safari\//i.test(ua);

  let browser: PwaBrowser = 'other';
  let browserLabel = 'הדפדפן שלך';

  if (isWebView) {
    browser = 'webview';
    browserLabel = 'דפדפן פנימי';
  } else if (isSamsung) {
    browser = 'samsung';
    browserLabel = 'Samsung Internet';
  } else if (isEdge) {
    browser = 'edge';
    browserLabel = 'Microsoft Edge';
  } else if (isFirefox) {
    browser = 'firefox';
    browserLabel = 'Firefox';
  } else if (isChrome) {
    browser = 'chrome';
    browserLabel = 'Google Chrome';
  } else if (isSafari) {
    browser = 'safari';
    browserLabel = 'Safari';
  }

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true;

  // Only Chromium-family browsers on Android/Desktop fire `beforeinstallprompt`
  const supportsNativePrompt =
    !isIOS &&
    !isWebView &&
    (browser === 'chrome' || browser === 'edge' || browser === 'samsung');

  return {
    os,
    browser,
    browserLabel,
    isStandalone,
    supportsNativePrompt,
    isMobile: isAndroid || isIOS,
  };
}

export function getInstallFallbackGuide(env: PwaEnvironment, appName = 'MySpace'): PwaInstallGuide {
  // 1. Apple iOS / iPadOS (Rule 19: always clear visual step-by-step guidance)
  if (env.os === 'ios') {
    if (env.browser === 'webview') {
      return {
        badge: '📱 אייפון / אייפד — דפדפן פנימי',
        title: `התקנת ${appName} באייפון`,
        steps: [
          'לחץ על כפתור ״פתח ב-Safari״ (סמל המצפן 🧭 בפינת המסך).',
          'ב-Safari לחץ על סמל השיתוף ⬆️ בתחתית המסך.',
          'בחר ״הוסף למסך הבית״ ← ״הוסף״.',
        ],
      };
    }
    if (env.browser === 'chrome' || env.browser === 'edge') {
      return {
        badge: `📱 אייפון / אייפד — ${env.browserLabel}`,
        title: `הוספת ${appName} למסך הבית`,
        steps: [
          `לחץ על סמל השיתוף ⬆️ בשורת הכתובת למעלה (ב-${env.browserLabel}).`,
          'גלול מעט ובחר ״הוסף למסך הבית״ (Add to Home Screen).',
          'לחץ ״הוסף״ בפינה העליונה — והאייקון יופיע במסך הבית.',
        ],
      };
    }
    if (env.browser === 'firefox') {
      return {
        badge: '📱 אייפון / אייפד — Firefox',
        title: `הוספת ${appName} למסך הבית`,
        steps: [
          'לחץ על תפריט ☰ בתחתית המסך ← ״שתף״ (Share).',
          'בחר ״הוסף למסך הבית״ ← ״הוסף״.',
        ],
        note: 'לחוויה הטובה ביותר באייפון מומלץ לפתוח בדפדפן Safari.',
      };
    }
    // Default iOS Safari (supports BOTH iOS 26 Compact Bar `•••` AND classic Safari Share `⬆️`)
    return {
      badge: '📱 אייפון / אייפד — Safari',
      title: `הוספת ${appName} למסך הבית`,
      steps: [
        'בסרגל של Safari למטה: לחץ על ••• (3 נקודות) ← ״שתף״ ⬆️ — או ישירות על סמל השיתוף ⬆️ אם הוא גלוי אצלך.',
        'בתפריט שנפתח לחץ על ״עוד״ (או גלול למטה) ובחר ➕ ״הוסף למסך הבית״ (Add to Home Screen).',
        'לחץ על ״הוסף״ (Add) בפינה העליונה — והאייקון יופיע במסך הבית.',
      ],
      note: 'נפתחת מקישור בוואטסאפ? לחץ קודם על 🧭 בפינת המסך כדי לעבור ל-Safari.',
    };
  }

  // 2. Android (Rule 19: only shown when native 1-tap `prompt()` wasn't fired by browser)
  if (env.os === 'android') {
    if (env.browser === 'webview') {
      return {
        badge: '🤖 אנדרואיד — נפתח מתוך אפליקציה אחרת',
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
