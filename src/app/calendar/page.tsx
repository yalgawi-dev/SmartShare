'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSpaces } from '@/app/context/SpacesContext';
import { SmartCalendarWidget } from '@/components/widgets/Calendar/SmartCalendarWidget';
import { APP_VERSION, MAIN_APP_ORIGIN } from '@/constants/version';
import { openCalendarAppWithSso } from '@/services/calendarSsoHandoff';

/**
 * Standalone Master Calendar Page (`/calendar`)
 * Works 100% independently — even if the user has ZERO spaces!
 * Automatically merges the user's Private Personal Calendar (`🔒 אישי שלי`)
 * with ALL standalone Calendar Layers & Space calendars.
 */
export default function StandaloneCalendarPage() {
  const { spaces } = useSpaces() as any;
  const [isParentingMode, setIsParentingMode] = useState(false);
  const [startInCalendar, setStartInCalendar] = useState(false);
  const [isCalendarOrigin, setIsCalendarOrigin] = useState(false);
  const [isStandaloneMode, setIsStandaloneMode] = useState(true);
  const [calInstallPrompt, setCalInstallPrompt] = useState<any>(null);
  const [showCustomTabHint, setShowCustomTabHint] = useState(false);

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
    const host = window.location.hostname.toLowerCase();
    const onCalHost = host.startsWith('cal.') || host.includes('calendar');
    setIsCalendarOrigin(onCalHost);
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    setIsStandaloneMode(standalone);
    try {
      setStartInCalendar(localStorage.getItem('smartshare_start_in_calendar') === '1');
    } catch {}

    if (onCalHost && !standalone) {
      if ((window as any).deferredPWAInstallPrompt) {
        setCalInstallPrompt((window as any).deferredPWAInstallPrompt);
      }
      const onPrompt = (e: any) => {
        e.preventDefault();
        (window as any).deferredPWAInstallPrompt = e;
        setCalInstallPrompt(e);
        setShowCustomTabHint(false);
      };
      const onInstalled = () => {
        setIsStandaloneMode(true);
        setCalInstallPrompt(null);
      };
      window.addEventListener('beforeinstallprompt', onPrompt);
      window.addEventListener('appinstalled', onInstalled);
      return () => {
        window.removeEventListener('beforeinstallprompt', onPrompt);
        window.removeEventListener('appinstalled', onInstalled);
      };
    }
  }, []);

  const handleInstallOnCalendarOrigin = async () => {
    if (typeof window === 'undefined') return;
    const ua = navigator.userAgent;
    const isIOS = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    if (isIOS) {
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
        }
        return;
      } catch {}
    }
    setShowCustomTabHint(true);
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
      {/* Dedicated Calendar Origin Install Banner (shown ONLY when opened in browser/Custom Tab, hidden once installed!) */}
      {isCalendarOrigin && !isStandaloneMode && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
            padding: '0.65rem 0.8rem',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #eef2ff 0%, #dbeafe 100%)',
            border: '2px solid #4f46e5',
            boxShadow: '0 6px 18px rgba(79,70,229,0.2)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
              <img
                src="/icons/calendar-192x192.png"
                alt="יומן MySpace"
                style={{ width: '34px', height: '34px', borderRadius: '9px', flexShrink: 0 }}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#1e1b4b' }}>
                  התקנת אייקון ״יומן MySpace״
                </div>
                <div style={{ fontSize: '0.7rem', color: '#4338ca', fontWeight: 700 }}>
                  אתה כבר מחובר! לחץ להתקנת האייקון למסך הבית
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleInstallOnCalendarOrigin}
              style={{
                padding: '0.48rem 0.85rem',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.78rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                boxShadow: '0 3px 10px rgba(79,70,229,0.32)',
              }}
            >
              ⬇️ התקן עכשיו
            </button>
          </div>
          {showCustomTabHint && (
            <div
              style={{
                fontSize: '0.74rem',
                fontWeight: 800,
                color: '#92400e',
                background: '#fffbeb',
                border: '1px solid #fcd34d',
                borderRadius: '10px',
                padding: '0.45rem 0.65rem',
                lineHeight: 1.4,
              }}
            >
              👆 לחץ על <strong>3 הנקודות (⋮)</strong> למעלה משמאל ← בחר <strong>״הוסף למסך הבית״</strong> (או <strong>״פתח ב-Chrome״</strong> ואז התקן).
            </div>
          )}
        </div>
      )}

      {/* Quick Access Strip (hidden when already running on dedicated Calendar Origin) */}
      {!isCalendarOrigin && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.45rem',
            flexWrap: 'wrap',
            padding: '0.42rem 0.65rem',
            borderRadius: '12px',
            background: startInCalendar ? '#eef2ff' : '#ffffff',
            border: startInCalendar ? '1.5px solid #818cf8' : '1px solid #e2e8f0',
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

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <span style={{ fontSize: '0.71rem', fontWeight: 800, color: startInCalendar ? '#312e81' : '#475569' }}>
              🚀 פתח ישר ביומן
            </span>
            <button
              type="button"
              onClick={toggleStartInCalendar}
              role="switch"
              aria-checked={startInCalendar}
              style={{
                width: '38px',
                height: '22px',
                borderRadius: '999px',
                border: 'none',
                background: startInCalendar ? '#4f46e5' : '#cbd5e1',
                position: 'relative',
                cursor: 'pointer',
                transition: 'background 0.18s ease',
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: '2px',
                  left: startInCalendar ? '18px' : '2px',
                  width: '18px',
                  height: '18px',
                  borderRadius: '50%',
                  background: '#ffffff',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.22)',
                  transition: 'left 0.18s ease',
                }}
              />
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
          {isCalendarOrigin ? (
            <a
              href={MAIN_APP_ORIGIN}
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
