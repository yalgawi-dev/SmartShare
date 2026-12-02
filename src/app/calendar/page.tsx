'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSpaces } from '@/app/context/SpacesContext';
import { SmartCalendarWidget } from '@/components/widgets/Calendar/SmartCalendarWidget';
import { APP_VERSION } from '@/constants/version';

/**
 * Standalone Master Calendar Page (`/calendar`)
 * Works 100% independently — even if the user has ZERO spaces!
 * Automatically merges the user's Private Personal Calendar (`🔒 אישי שלי`)
 * with ALL standalone Calendar Layers & Space calendars.
 */
export default function StandaloneCalendarPage() {
  const { spaces } = useSpaces() as any;
  const [isParentingMode, setIsParentingMode] = useState(false);
  const [showIconPill, setShowIconPill] = useState(false);
  const [isInstallHighlight, setIsInstallHighlight] = useState(false);
  const [calInstallPrompt, setCalInstallPrompt] = useState<any>(null);

  useEffect(() => {
    const onModeChange = (e: Event) => {
      const detail = (e as CustomEvent<{ isParenting?: boolean }>).detail;
      setIsParentingMode(Boolean(detail?.isParenting));
    };
    window.addEventListener('smartshare:calendar_mode_change', onModeChange);
    return () => window.removeEventListener('smartshare:calendar_mode_change', onModeChange);
  }, []);

  // 1-Tap Home-Screen Calendar Icon Installer (Android 1-Tap Native / iOS Guided — Rule 19)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const wantsInstall = params.get('install') === '1';
    const alreadyInstalled = localStorage.getItem('smartshare_calendar_icon_installed') === '1';
    const dismissed = localStorage.getItem('smartshare_calendar_icon_dismissed') === '1';

    if (wantsInstall) {
      setIsInstallHighlight(true);
      setShowIconPill(true);
    } else if (!alreadyInstalled && !dismissed) {
      setShowIconPill(true);
    }

    if ((window as any).deferredPWAInstallPrompt) {
      setCalInstallPrompt((window as any).deferredPWAInstallPrompt);
    }
    const onPrompt = (e: any) => {
      e.preventDefault();
      (window as any).deferredPWAInstallPrompt = e;
      setCalInstallPrompt(e);
    };
    const onInstalled = () => {
      try { localStorage.setItem('smartshare_calendar_icon_installed', '1'); } catch {}
      setShowIconPill(false);
      setCalInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallCalendarIcon = async () => {
    if (typeof window === 'undefined') return;
    const ua = navigator.userAgent;
    const isIOS = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    const isAndroid = /Android/.test(ua);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;

    // 1. Android Chrome with native prompt ready -> 1-Tap Native Install!
    const promptEvent = calInstallPrompt || (window as any).deferredPWAInstallPrompt;
    if (!isIOS && promptEvent) {
      try {
        promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (outcome === 'accepted') {
          try { localStorage.setItem('smartshare_calendar_icon_installed', '1'); } catch {}
          setShowIconPill(false);
        }
        setCalInstallPrompt(null);
        (window as any).deferredPWAInstallPrompt = null;
        return;
      } catch {}
    }

    // 2. Android opened from inside installed MySpace PWA -> open /calendar?install=1 in Chrome for 1-tap icon install
    if (isAndroid && isStandalone) {
      window.location.href =
        'intent://smart-share-tvwn-delta.vercel.app/calendar?install=1#Intent;scheme=https;package=com.android.chrome;end';
      return;
    }

    // 3. Apple iOS (Safari / Chrome) -> trigger guided visual iOS install guide (Rule 19)
    if (isIOS) {
      window.dispatchEvent(new CustomEvent('trigger-pwa-install'));
      return;
    }

    // 4. Desktop / Android Chrome fallback if Chrome didn't fire prompt yet (e.g. menu -> Add to Home Screen)
    alert('להוספת אייקון היומן למסך הבית: לחץ על תפריט הדפדפן (⋮) ובחר "הוסף למסך הבית" / "התקן אפליקציה".');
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
      {/* Optional 1-Tap Home-Screen Calendar Icon Pill */}
      {showIconPill && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            padding: isInstallHighlight ? '0.65rem 0.8rem' : '0.45rem 0.65rem',
            borderRadius: '14px',
            background: isInstallHighlight
              ? 'linear-gradient(135deg, #eef2ff 0%, #dbeafe 100%)'
              : '#ffffff',
            border: isInstallHighlight ? '2px solid #4f46e5' : '1px solid #e2e8f0',
            boxShadow: isInstallHighlight
              ? '0 6px 18px rgba(79, 70, 229, 0.2)'
              : '0 2px 6px rgba(15, 23, 42, 0.04)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
            <img
              src="/icons/calendar-192x192.png"
              alt="יומן"
              style={{ width: '32px', height: '32px', borderRadius: '8px', flexShrink: 0 }}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#1e1b4b', lineHeight: 1.2 }}>
                גישה ליומן בלחיצה אחת ממסך הבית
              </div>
              <div style={{ fontSize: '0.68rem', color: '#475569', fontWeight: 600 }}>
                הוסף אייקון 📅 נפרד ליומן (נשאר זמין גם בתפריט הראשי)
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
            <button
              type="button"
              onClick={handleInstallCalendarIcon}
              style={{
                padding: '0.42rem 0.72rem',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.75rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                boxShadow: '0 3px 10px rgba(79, 70, 229, 0.28)',
              }}
            >
              📲 הוסף אייקון
            </button>
            <button
              type="button"
              onClick={() => {
                try { localStorage.setItem('smartshare_calendar_icon_dismissed', '1'); } catch {}
                setShowIconPill(false);
              }}
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
                color: '#64748b',
                fontWeight: 800,
                fontSize: '0.72rem',
                cursor: 'pointer',
              }}
              title="הסתר"
            >
              ✕
            </button>
          </div>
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
          <Link
            href="/"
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
