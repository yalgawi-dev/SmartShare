'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';

/**
 * Clean Install App Header Button (Rules 19 & 22):
 * - Android (Chrome / Samsung Internet): fires native 1-Tap `prompt()` directly whenever `beforeinstallprompt` is ready!
 * - Zero `window.alert()`! If tapped on very first load before browser SW activates `beforeinstallprompt`,
 *   offers a sleek 1-tap refresh/Samsung-aware sheet instead of a broken Chrome-only alert.
 * - Apple (iOS): triggers the guided visual iOS install flow (`trigger-pwa-install`).
 * - Automatically hides when running as installed PWA or right after `appinstalled`.
 */
export default function InstallAppHeaderButton() {
  const [show, setShow] = useState(false);
  const [promptReady, setPromptReady] = useState(false);
  const [fallbackModal, setFallbackModal] = useState<'samsung' | 'android' | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    if (isStandalone) return;

    setShow(true);
    if ((window as any).deferredPWAInstallPrompt) {
      setPromptReady(true);
    }

    const onBeforeInstall = (e: any) => {
      e.preventDefault();
      (window as any).deferredPWAInstallPrompt = e;
      setPromptReady(true);
      setFallbackModal(null);
    };

    const onAppInstalled = () => {
      (window as any).deferredPWAInstallPrompt = null;
      setPromptReady(false);
      setFallbackModal(null);
      setShow(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (!show) return null;

  const handleInstallClick = () => {
    if (typeof window === 'undefined') return;
    const promptEvent = (window as any).deferredPWAInstallPrompt;
    if (promptEvent) {
      try {
        promptEvent.prompt();
        promptEvent.userChoice.then(({ outcome }: any) => {
          if (outcome === 'accepted') {
            (window as any).deferredPWAInstallPrompt = null;
            setPromptReady(false);
            setShow(false);
          }
        });
        return;
      } catch (e) {
        console.error('Install prompt error', e);
      }
    }

    const ua = navigator.userAgent;
    const isAndroid = /Android/.test(ua);
    const isSamsung = /SamsungBrowser/i.test(ua);

    if (isAndroid) {
      // Never use `window.alert()` (Rule 22) and never show wrong Chrome-only instructions on Samsung Internet!
      setFallbackModal(isSamsung ? 'samsung' : 'android');
      return;
    }

    // Apple (iOS) — open guided visual Safari install sheet (Rule 19)
    window.dispatchEvent(new Event('trigger-pwa-install'));
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        title={promptReady ? 'התקן אפליקציה בלחיצה אחת' : 'התקן אפליקציה למסך הבית'}
        style={{
          background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
          color: 'white',
          border: 'none',
          padding: '0 14px',
          height: '40px',
          borderRadius: '20px',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          cursor: 'pointer',
          boxShadow: '0 4px 10px rgba(16, 185, 129, 0.3)',
          fontWeight: '700',
          fontSize: '0.85rem',
          animation: 'pulseGlow 2.5s infinite',
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
          <polyline points="7 10 12 15 17 10"></polyline>
          <line x1="12" y1="15" x2="12" y2="3"></line>
        </svg>
        התקן
      </button>

      {fallbackModal && typeof document !== 'undefined' && createPortal(
        <div
          dir="rtl"
          onClick={() => setFallbackModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100001,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '420px',
              background: '#ffffff',
              borderRadius: '22px',
              padding: '1.15rem',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
              textAlign: 'right',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 900, fontSize: '0.98rem', color: '#0f172a' }}>
                📲 התקנת MySpace למסך הבית
              </div>
              <button
                type="button"
                onClick={() => setFallbackModal(null)}
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  border: 'none',
                  background: '#f1f5f9',
                  color: '#475569',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
            <div style={{ fontSize: '0.84rem', color: '#334155', lineHeight: 1.5 }}>
              {fallbackModal === 'samsung' ? (
                <>
                  בדפדפן <strong>Samsung Internet</strong>, ניתן לרענן פעם אחת להתקנה אוטומטית בלחיצה, או ללחוץ בתפריט למטה על{' '}
                  <strong>⊕ הוסף דף ל- ← מסך הבית</strong> (או על חץ ההורדה ↓ בשורת הכתובת למעלה).
                </>
              ) : (
                <>
                  הדפדפן עדיין מסיים להכין את ההתקנה המהירה. לחץ על <strong>רענן להתקנה אוטומטית</strong> והחלונית תיפתח מיד (או שהאפליקציה כבר מותקנת במכשירך).
                </>
              )}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  flex: 1.4,
                  padding: '0.72rem',
                  borderRadius: '12px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                }}
              >
                🔄 רענן להתקנה אוטומטית
              </button>
              <button
                type="button"
                onClick={() => setFallbackModal(null)}
                style={{
                  flex: 1,
                  padding: '0.72rem',
                  borderRadius: '12px',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#334155',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                }}
              >
                סגור
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
