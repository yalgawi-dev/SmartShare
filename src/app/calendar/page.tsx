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
  const [startInCalendar, setStartInCalendar] = useState(false);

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
    try {
      setStartInCalendar(localStorage.getItem('smartshare_start_in_calendar') === '1');
    } catch {}
  }, []);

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
      {/* 1-Tap Startup Preference: Launch MySpace straight into Calendar (zero extra installs!) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          padding: '0.42rem 0.7rem',
          borderRadius: '12px',
          background: startInCalendar ? '#eef2ff' : '#ffffff',
          border: startInCalendar ? '1.5px solid #818cf8' : '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
          <span style={{ fontSize: '1rem' }}>🚀</span>
          <span style={{ fontSize: '0.76rem', fontWeight: 800, color: startInCalendar ? '#312e81' : '#334155' }}>
            פתח ישר ביומן בכניסה ל-MySpace
          </span>
        </div>
        <button
          type="button"
          onClick={toggleStartInCalendar}
          role="switch"
          aria-checked={startInCalendar}
          style={{
            width: '42px',
            height: '24px',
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
              top: '3px',
              left: startInCalendar ? '21px' : '3px',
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
