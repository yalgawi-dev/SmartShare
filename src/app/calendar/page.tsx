'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/app/context/AuthContext';
import { useSpaces } from '@/app/context/SpacesContext';
import { SmartCalendarWidget } from '@/components/widgets/Calendar/SmartCalendarWidget';
import { APP_VERSION, MAIN_APP_ORIGIN } from '@/constants/version';
import {
  openCalendarAppWithSso,
  prefetchSsoHandoffCode,
} from '@/services/calendarSsoHandoff';
import {
  detectPwaEnvironment,
  getInstallFallbackGuide,
  type PwaEnvironment,
} from '@/utils/pwaInstallEnvironment';

/**
 * Standalone Master Calendar Page (`/calendar`)
 * Works 100% independently — even if the user has ZERO spaces!
 * Automatically merges the user's Private Personal Calendar (`🔒 אישי שלי`)
 * with ALL standalone Calendar Layers & Space calendars.
 */
export default function StandaloneCalendarPage() {
  const { user } = useAuth() as any;
  const { spaces } = useSpaces() as any;
  const hasInstalledCalendarIcon = Boolean(user?.calendarIconInstalled);
  const [isParentingMode, setIsParentingMode] = useState(false);
  const [learningHubMeta, setLearningHubMeta] = useState<{ hasHub: boolean; pendingCount: number }>({
    hasHub: false,
    pendingCount: 0,
  });

  useEffect(() => {
    const onHubMeta = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail && typeof detail.hasHub === 'boolean') {
        setLearningHubMeta({
          hasHub: detail.hasHub,
          pendingCount: Number(detail.pendingCount || 0),
        });
      }
    };
    window.addEventListener('smartshare:calendar_learning_hub_meta', onHubMeta);
    return () => window.removeEventListener('smartshare:calendar_learning_hub_meta', onHubMeta);
  }, []);
  const [startInCalendar, setStartInCalendar] = useState(false);
  const [isCalendarOrigin, setIsCalendarOrigin] = useState(false);
  const [isStandaloneMode, setIsStandaloneMode] = useState(true);
  const [isSetupIntent, setIsSetupIntent] = useState(false);
  const [pwaEnv, setPwaEnv] = useState<PwaEnvironment>(() => detectPwaEnvironment());
  const [calInstallPrompt, setCalInstallPrompt] = useState<any>(null);
  const [promptWaitElapsed, setPromptWaitElapsed] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [stripDismissed, setStripDismissed] = useState(false);

  useEffect(() => {
    const onModeChange = (e: Event) => {
      const detail = (e as CustomEvent<{ isParenting?: boolean }>).detail;
      setIsParentingMode(Boolean(detail?.isParenting));
    };
    window.addEventListener('smartshare:calendar_mode_change', onModeChange);
    return () => window.removeEventListener('smartshare:calendar_mode_change', onModeChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const detected = detectPwaEnvironment();
    setPwaEnv(detected);

    const host = window.location.hostname.toLowerCase();
    const onCalHost = host.startsWith('cal.') || host.includes('calendar');
    setIsCalendarOrigin(onCalHost);

    setIsStandaloneMode(detected.isStandalone);

    const url = new URL(window.location.href);
    const hasSetup = url.searchParams.get('setup') === '1' || sessionStorage.getItem('smartshare_cal_setup') === '1';
    if (url.searchParams.get('setup') === '1') {
      try { sessionStorage.setItem('smartshare_cal_setup', '1'); } catch {}
      url.searchParams.delete('setup');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
    setIsSetupIntent(hasSetup);

    try {
      setStartInCalendar(localStorage.getItem('smartshare_start_in_calendar') === '1');
      setStripDismissed(localStorage.getItem('smartshare_cal_strip_dismissed') === '1');
      // Only honor stale `smartshare_cal_installed` when NOT explicitly arriving via `?setup=1`!
      if (!hasSetup && localStorage.getItem('smartshare_cal_installed') === '1') {
        setBannerDismissed(true);
      }
    } catch {}

    if (onCalHost) {
      let promptTimer: ReturnType<typeof setTimeout> | null = null;
      if ((window as any).deferredPWAInstallPrompt) {
        setCalInstallPrompt((window as any).deferredPWAInstallPrompt);
      } else if (hasSetup) {
        // Give Chromium up to 2.5s to fire `beforeinstallprompt`; if it doesn't (already installed,
        // Firefox, Edge, WebView, or Chrome cooldown), surface the exact browser-specific guide!
        promptTimer = setTimeout(() => setPromptWaitElapsed(true), detected.supportsNativePrompt ? 2500 : 150);
      }
      const onPrompt = (e: any) => {
        e.preventDefault();
        (window as any).deferredPWAInstallPrompt = e;
        setCalInstallPrompt(e);
        if (promptTimer) clearTimeout(promptTimer);
      };
      const onInstalled = () => {
        setIsStandaloneMode(true);
        setIsSetupIntent(false);
        setBannerDismissed(true);
        setCalInstallPrompt(null);
        try {
          sessionStorage.removeItem('smartshare_cal_setup');
          localStorage.setItem('smartshare_cal_installed', '1');
        } catch {}
      };
      window.addEventListener('beforeinstallprompt', onPrompt);
      window.addEventListener('appinstalled', onInstalled);

      return () => {
        if (promptTimer) clearTimeout(promptTimer);
        window.removeEventListener('beforeinstallprompt', onPrompt);
        window.removeEventListener('appinstalled', onInstalled);
      };
    }
  }, []);

  // Pre-mint a fresh 90s SSO code while viewing /calendar on Android so tapping
  // "התקן אייקון יומן נפרד" or "פתח ב-Chrome להתקנה בקליק אחד" fires 100% synchronously!
  useEffect(() => {
    if (!user?.id || pwaEnv.os !== 'android') return;
    if (!isCalendarOrigin && !hasInstalledCalendarIcon) {
      prefetchSsoHandoffCode();
    } else if (isCalendarOrigin && isSetupIntent && !calInstallPrompt) {
      prefetchSsoHandoffCode();
    }
  }, [user?.id, pwaEnv.os, isCalendarOrigin, hasInstalledCalendarIcon, isSetupIntent, calInstallPrompt]);

  // Cross-origin truth sync: when opened directly from the installed `יומן MySpace` Home-Screen icon
  // (NOT from ?setup=1 Custom Tab!), stamp `calendarIconInstalled: true` on Firestore `users/{uid}`!
  useEffect(() => {
    if (!isCalendarOrigin || !isStandaloneMode || isSetupIntent || !user?.id || user?.calendarIconInstalled) return;
    setDoc(doc(db, 'users', user.id), { calendarIconInstalled: true }, { merge: true }).catch(() => {});
  }, [isCalendarOrigin, isStandaloneMode, isSetupIntent, user?.id, user?.calendarIconInstalled]);

  const handleInstallOnCalendarOrigin = async () => {
    if (typeof window === 'undefined') return;
    if (pwaEnv.os === 'ios') {
      window.dispatchEvent(new CustomEvent('trigger-pwa-install'));
      return;
    }
    const promptEvent = calInstallPrompt || (window as any).deferredPWAInstallPrompt;
    if (promptEvent) {
      try {
        promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        setCalInstallPrompt(null);
        (window as any).deferredPWAInstallPrompt = null;
        if (outcome === 'accepted') {
          setIsStandaloneMode(true);
          setIsSetupIntent(false);
          setBannerDismissed(true);
          try {
            sessionStorage.removeItem('smartshare_cal_setup');
            localStorage.setItem('smartshare_cal_installed', '1');
          } catch {}
          if (user?.id) {
            setDoc(doc(db, 'users', user.id), { calendarIconInstalled: true }, { merge: true }).catch(() => {});
          }
        }
        return;
      } catch {}
    }
    setPromptWaitElapsed(true);
  };

  const handleOpenDedicatedCalendarInstall = () => {
    void openCalendarAppWithSso();
  };

  const toggleStartInCalendar = () => {
    const next = !startInCalendar;
    setStartInCalendar(next);
    try {
      if (next) {
        localStorage.setItem('smartshare_start_in_calendar', '1');
      } else {
        localStorage.removeItem('smartshare_start_in_calendar');
      }
    } catch {}
  };

  const allCalendarSpaces = useMemo(
    () =>
      (Array.isArray(spaces) ? spaces : []).filter(
        (sp: any) =>
          sp &&
          !sp.deletedAt &&
          Array.isArray(sp.features) &&
          sp.features.includes('smart_calendar')
      ),
    [spaces]
  );

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        background: '#f8fafc',
        padding: '0.45rem 0.55rem 7.2rem',
        maxWidth: '640px',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.4rem',
      }}
    >
      {/* Dedicated Calendar Origin Install Banner (Single Source of Truth — Rule 19):
          - Android / Desktop Chrome & Edge: native 1-tap `calInstallPrompt` when ready;
            if user explicitly arrived via `?setup=1` and prompt didn't fire (already installed / Firefox / Edge / WebView),
            surfaces exact browser-specific instructions instead of silently disappearing!
          - Apple (iOS / iPadOS): tailored visual guide for Safari / Chrome / Edge / WebView */}
      {isCalendarOrigin &&
        !bannerDismissed &&
        (isSetupIntent || (!isStandaloneMode && (pwaEnv.os === 'ios' || Boolean(calInstallPrompt)))) && (() => {
        const calGuide = getInstallFallbackGuide(pwaEnv, 'יומן MySpace');
        return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            padding: '0.7rem 0.85rem',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #eef2ff 0%, #dbeafe 100%)',
            border: '2px solid #4f46e5',
            boxShadow: '0 6px 18px rgba(79,70,229,0.2)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
              <img
                src="/icons/calendar-192x192.png"
                alt="יומן MySpace"
                style={{ width: '36px', height: '36px', borderRadius: '9px', flexShrink: 0 }}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#1e1b4b' }}>
                  התקנת אייקון ״יומן MySpace״ במסך הבית
                </div>
                <div style={{ fontSize: '0.71rem', color: '#4338ca', fontWeight: 700 }}>
                  ✅ התחברת אוטומטית בלי SMS • {calGuide.badge}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setBannerDismissed(true);
                setIsSetupIntent(false);
                try { sessionStorage.removeItem('smartshare_cal_setup'); } catch {}
              }}
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '8px',
                border: '1px solid #c7d2fe',
                background: '#ffffff',
                color: '#475569',
                fontWeight: 800,
                fontSize: '0.75rem',
                cursor: 'pointer',
                flexShrink: 0,
              }}
              title="סגור"
            >
              ✕
            </button>
          </div>

          {/* Case 1: Native 1-Tap Prompt Ready (Android / Desktop Chrome, Edge, Samsung) */}
          {pwaEnv.os !== 'ios' && Boolean(calInstallPrompt) && (
            <button
              type="button"
              onClick={handleInstallOnCalendarOrigin}
              style={{
                width: '100%',
                padding: '0.62rem 0.9rem',
                borderRadius: '11px',
                border: 'none',
                background: 'linear-gradient(135deg, #16a34a, #059669)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.86rem',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(22,163,74,0.32)',
              }}
            >
              ⬇️ התקן עכשיו בקליק אחד
            </button>
          )}

          {/* Case 2: Waiting briefly (<=2.5s) for Chromium beforeinstallprompt on ?setup=1 */}
          {pwaEnv.os !== 'ios' && !calInstallPrompt && pwaEnv.supportsNativePrompt && !promptWaitElapsed && (
            <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#312e81', padding: '0.45rem 0.65rem', background: '#ffffff', borderRadius: '10px', border: '1px solid #c7d2fe' }}>
              ⏳ מכין התקנה בקליק אחד עבור {pwaEnv.browserLabel}...
            </div>
          )}

          {/* Case 3: When native 1-tap prompt wasn't fired (iOS, Chrome Custom Tab, Firefox, Edge, WebView) */}
          {(pwaEnv.os === 'ios' || (!calInstallPrompt && (!pwaEnv.supportsNativePrompt || promptWaitElapsed))) && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                fontSize: '0.78rem',
                fontWeight: 700,
                color: '#1e3a8a',
                background: '#ffffff',
                border: '1.5px solid #93c5fd',
                borderRadius: '11px',
                padding: '0.68rem 0.78rem',
                lineHeight: 1.5,
              }}
            >
              {/* Non-Chrome Android containers (WhatsApp/IG WebView or Samsung Internet): 1-tap escape into Full Chrome genuinely switches apps! */}
              {pwaEnv.os === 'android' && (pwaEnv.browser === 'webview' || pwaEnv.browser === 'samsung') && (
                <>
                  <button
                    type="button"
                    onClick={() => void openCalendarAppWithSso()}
                    style={{
                      width: '100%',
                      padding: '0.68rem 0.9rem',
                      borderRadius: '11px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #16a34a, #059669)',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                      boxShadow: '0 4px 12px rgba(22,163,74,0.3)',
                    }}
                  >
                    🚀 פתח ב-Chrome להתקנה בקליק אחד
                  </button>
                  <div style={{ fontSize: '0.73rem', color: '#475569', background: '#f8fafc', padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    {calGuide.steps[0]} ← {calGuide.steps[1]}
                  </div>
                </>
              )}

              {/* Android Chrome Custom Tab (hosted by MySpace PWA — Chrome forbids JS escaping CCT into Chrome,
                  so NEVER render a looping Chrome intent button! Show clean 2-tap visual cue directly to the real ⋮ menu!) */}
              {pwaEnv.os === 'android' && pwaEnv.browser === 'chrome' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div style={{ fontWeight: 900, fontSize: '0.86rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span>↖️</span>
                    <span>התקנה ב-2 לחיצות מהתפריט העליון:</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', color: '#1e293b', fontWeight: 700 }}>
                    <div>
                      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '50%', background: '#4f46e5', color: '#fff', fontSize: '0.72rem', fontWeight: 900, marginLeft: '6px' }}>1</span>
                      לחץ על <strong>⋮</strong> (3 הנקודות בפינה העליונה משמאל)
                    </div>
                    <div>
                      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '50%', background: '#16a34a', color: '#fff', fontSize: '0.72rem', fontWeight: 900, marginLeft: '6px' }}>2</span>
                      בחר <strong>״התקנה ויצירת קיצור דרך״</strong> (או ״הוסף למסך הבית״)
                    </div>
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#475569', background: '#f8fafc', padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    ℹ️ אם האייקון כבר הותקן בעבר, פשוט פתח אותו ישירות ממסך הבית.
                  </div>
                </div>
              )}

              {/* Other Android browsers (Firefox / Edge) & Desktop & iOS: concise exact browser steps */}
              {(pwaEnv.os !== 'android' || (pwaEnv.browser !== 'chrome' && pwaEnv.browser !== 'webview' && pwaEnv.browser !== 'samsung')) && (
                <>
                  <div style={{ fontWeight: 900, color: '#0f172a' }}>{calGuide.title}:</div>
                  <ol style={{ margin: 0, paddingRight: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                    {calGuide.steps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                  {calGuide.note && (
                    <div style={{ fontSize: '0.72rem', color: '#475569', background: '#f8fafc', padding: '0.35rem 0.55rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                      ℹ️ {calGuide.note}
                    </div>
                  )}
                </>
              )}

              {pwaEnv.os === 'ios' && (
                <button
                  type="button"
                  onClick={handleInstallOnCalendarOrigin}
                  style={{
                    alignSelf: 'flex-start',
                    padding: '0.42rem 0.8rem',
                    borderRadius: '9px',
                    border: 'none',
                    background: '#2563eb',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                  }}
                >
                  ✨ הראה לי איפה ללחוץ
                </button>
              )}
            </div>
          )}
        </div>
        );
      })()}

      {/* Dedicated Calendar Icon Install Strip (shown ONLY when icon not yet installed; preference lives in Settings) */}
      {!isCalendarOrigin && !stripDismissed && !hasInstalledCalendarIcon && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.4rem',
            padding: '0.42rem 0.65rem',
            borderRadius: '12px',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
          }}
        >
          <button
            type="button"
            onClick={handleOpenDedicatedCalendarInstall}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '9px',
              border: 'none',
              background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: '0.73rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              boxShadow: '0 2px 8px rgba(79,70,229,0.25)',
            }}
          >
            <span>📲</span>
            <span>התקן אייקון יומן נפרד</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setStripDismissed(true);
              try { localStorage.setItem('smartshare_cal_strip_dismissed', '1'); } catch {}
            }}
            style={{
              width: '24px',
              height: '24px',
              borderRadius: '7px',
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              color: '#64748b',
              fontWeight: 800,
              fontSize: '0.7rem',
              cursor: 'pointer',
              flexShrink: 0,
            }}
            title="הסתר שורה זו"
          >
            ✕
          </button>
        </div>
      )}

      {/* Single Source of Truth Calendar Engine (Zero Duplication, Maximum Vertical Space!) */}
      <SmartCalendarWidget allCalendarSpaces={allCalendarSpaces} />

      {/* Standalone Calendar Floating Bottom Bar */}
      <nav
        style={{
          position: 'fixed',
          bottom: '1.25rem',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '96%',
          maxWidth: '420px',
          background: '#ffffff',
          border: '1px solid rgba(0,0,0,0.08)',
          borderRadius: '24px',
          padding: '0.4rem 0.6rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          boxShadow: '0 20px 40px rgba(0,0,0,0.15), 0 1px 3px rgba(0,0,0,0.1)',
          zIndex: 99999,
        }}
      >
        <div style={{ display: 'flex', flex: 1, justifyContent: 'space-evenly', alignItems: 'center' }}>
          {isCalendarOrigin ? (
            <a
              href={`${MAIN_APP_ORIGIN}/home`}
              style={{
                textDecoration: 'none',
                padding: '0.4rem 0.25rem',
                borderRadius: '14px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.15rem',
                color: '#475569',
              }}
            >
              <span style={{ fontSize: '1.2rem' }}>🏠</span>
              <span style={{ fontSize: '0.62rem', fontWeight: 800 }}>MySpace</span>
            </a>
          ) : (
            <Link
              href="/"
              prefetch={true}
              onClick={() => {
                try {
                  sessionStorage.setItem('smartshare_bypass_calendar_home', '1');
                } catch {}
              }}
              style={{
                textDecoration: 'none',
                padding: '0.4rem 0.25rem',
                borderRadius: '14px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.15rem',
                color: '#475569',
              }}
            >
              <span style={{ fontSize: '1.2rem' }}>🏠</span>
              <span style={{ fontSize: '0.62rem', fontWeight: 800 }}>ראשי</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_open_layers'))}
            style={{
              background: 'transparent',
              border: 'none',
              padding: '0.4rem 0.25rem',
              borderRadius: '14px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.15rem',
              cursor: 'pointer',
              color: '#4f46e5',
            }}
          >
            <span style={{ fontSize: '1.2rem' }}>📚</span>
            <span style={{ fontSize: '0.62rem', fontWeight: 800 }}>היומנים</span>
          </button>
        </div>

        {/* Center Hero Add FAB */}
        <div style={{ position: 'relative', marginTop: '-2.35rem', display: 'flex', justifyContent: 'center', zIndex: 10 }}>
          <div
            style={{
              position: 'absolute',
              top: '0.1rem',
              width: '72px',
              height: '72px',
              borderRadius: '50%',
              background: '#ffffff',
              borderTop: '1px solid rgba(0,0,0,0.08)',
              boxShadow: '0 -10px 20px rgba(0,0,0,0.04)',
              zIndex: 1,
            }}
          />
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_quick_add'))}
            style={{
              position: 'relative',
              zIndex: 2,
              background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
              border: 'none',
              borderRadius: '50%',
              width: '58px',
              height: '58px',
              color: '#ffffff',
              fontSize: '1.85rem',
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: '0 8px 20px rgba(79,70,229,0.42)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="הוסף משימה, פגישה או הערה"
          >
            +
          </button>
        </div>

        <div style={{ display: 'flex', flex: 1, justifyContent: 'space-evenly', alignItems: 'center' }}>
          {isParentingMode ? (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_toggle_swap'))}
              style={{
                background: 'transparent',
                border: 'none',
                padding: '0.4rem 0.25rem',
                borderRadius: '14px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.15rem',
                cursor: 'pointer',
                color: '#0284c7',
              }}
            >
              <span style={{ fontSize: '1.2rem' }}>🔄</span>
              <span style={{ fontSize: '0.62rem', fontWeight: 800 }}>החלף יום</span>
            </button>
          ) : learningHubMeta.hasHub ? (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_open_learning_hub'))}
              style={{
                position: 'relative',
                background: 'transparent',
                border: 'none',
                padding: '0.4rem 0.25rem',
                borderRadius: '14px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.15rem',
                cursor: 'pointer',
                color: '#312e81',
              }}
            >
              <span style={{ fontSize: '1.2rem' }}>🎓</span>
              <span style={{ fontSize: '0.62rem', fontWeight: 900 }}>למידה</span>
              {learningHubMeta.pendingCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: '2px',
                    right: '2px',
                    background: '#ef4444',
                    color: '#ffffff',
                    fontSize: '0.58rem',
                    fontWeight: 900,
                    padding: '0.02rem 0.3rem',
                    borderRadius: '999px',
                  }}
                >
                  {learningHubMeta.pendingCount}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_go_today'))}
              style={{
                background: 'transparent',
                border: 'none',
                padding: '0.4rem 0.25rem',
                borderRadius: '14px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.15rem',
                cursor: 'pointer',
                color: '#0284c7',
              }}
            >
              <span style={{ fontSize: '1.2rem' }}>📅</span>
              <span style={{ fontSize: '0.62rem', fontWeight: 800 }}>היום</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_open_settings'))}
            style={{
              background: 'transparent',
              border: 'none',
              padding: '0.4rem 0.25rem',
              borderRadius: '14px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.15rem',
              cursor: 'pointer',
              color: '#334155',
            }}
          >
            <span style={{ fontSize: '1.2rem' }}>⚙️</span>
            <span style={{ fontSize: '0.62rem', fontWeight: 800 }}>הגדרות</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
