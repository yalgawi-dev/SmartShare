'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { openMainAppInChromeWithSso, prefetchSsoHandoffCode } from '@/services/calendarSsoHandoff';
import {
  detectPwaEnvironment,
  getInstallFallbackGuide,
  type PwaEnvironment,
} from '@/utils/pwaInstallEnvironment';

/**
 * Clean Install App Header Button (Rules 19 & 22):
 * - Android Chrome: fires native 1-Tap `prompt()` directly (full WebAPK + external file Share Target!).
 * - Android Samsung Internet: 1-tap seamless SSO handoff to Google Chrome (`openMainAppInChromeWithSso`)
 *   so Galaxy users get BOTH 100% reliable installation AND full external file sharing from WhatsApp/Gallery!
 *   (Graceful fallback to Samsung direct install via `manifest-samsung.json` if Chrome isn't available.)
 * - Apple (iOS): triggers the guided visual iOS install flow (`trigger-pwa-install`).
 * - Automatically hides when running as installed PWA or right after `appinstalled`.
 */
export default function InstallAppHeaderButton() {
  const [show, setShow] = useState(false);
  const [promptReady, setPromptReady] = useState(false);
  const [handingOff, setHandingOff] = useState(false);
  const [fallbackEnv, setFallbackEnv] = useState<PwaEnvironment | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    if (isStandalone) return;

    setShow(true);
    const detectedEnv = detectPwaEnvironment();
    if (detectedEnv.os === 'android' && (detectedEnv.browser === 'samsung' || detectedEnv.browser === 'webview')) {
      prefetchSsoHandoffCode();
    }
    if ((window as any).deferredPWAInstallPrompt) {
      setPromptReady(true);
    }

    const onBeforeInstall = (e: any) => {
      e.preventDefault();
      (window as any).deferredPWAInstallPrompt = e;
      setPromptReady(true);
      setFallbackEnv(null);
    };

    const onAppInstalled = () => {
      (window as any).deferredPWAInstallPrompt = null;
      setPromptReady(false);
      setFallbackEnv(null);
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

  const handleInstallClick = async () => {
    if (typeof window === 'undefined' || handingOff) return;
    const env = detectPwaEnvironment();
    const isSamsungFallback = new URLSearchParams(window.location.search).get('samsungFallback') === '1';
    const isCalendarOnlyPage =
      (window.location.hostname.startsWith('cal.') || window.location.hostname.includes('calendar')) &&
      (window.location.pathname === '/' || window.location.pathname.startsWith('/calendar'));

    // Android Samsung Internet or Android WebView (WhatsApp/FB/IG): seamless 1-tap Chrome SSO handoff
    if (env.os === 'android' && (env.browser === 'samsung' || env.browser === 'webview') && !isCalendarOnlyPage && !isSamsungFallback) {
      setHandingOff(true);
      try {
        await openMainAppInChromeWithSso({ autoInstall: true });
      } finally {
        setTimeout(() => setHandingOff(false), 1800);
      }
      return;
    }

    // Native 1-Tap Install Prompt (Android/Desktop Chrome, Edge, Samsung)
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

    // Apple (iOS / iPadOS) — open guided visual install sheet (Rule 19)
    if (env.os === 'ios') {
      window.dispatchEvent(new Event('trigger-pwa-install'));
      return;
    }

    // Android (Chrome/Edge/Firefox/Samsung without prompt) OR Desktop (Windows/macOS without prompt):
    // Always show exact browser-specific modal (NEVER iOS guide on Desktop, NEVER window.alert!)
    setFallbackEnv(env);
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
        {handingOff ? 'מעביר...' : 'התקן'}
      </button>

      {fallbackEnv && typeof document !== 'undefined' && (() => {
        const isCalHost = window.location.hostname.startsWith('cal.') || window.location.hostname.includes('calendar');
        const guide = getInstallFallbackGuide(fallbackEnv, isCalHost ? 'יומן MySpace' : 'MySpace');
        return createPortal(
        <div
          dir="rtl"
          onClick={() => setFallbackEnv(null)}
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb', marginBottom: '2px' }}>
                  {guide.badge}
                </div>
                <div style={{ fontWeight: 900, fontSize: '0.98rem', color: '#0f172a' }}>
                  📲 {guide.title}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFallbackEnv(null)}
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  border: 'none',
                  background: '#f1f5f9',
                  color: '#475569',
                  fontWeight: 800,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                ✕
              </button>
            </div>
            <ol style={{ margin: 0, paddingRight: '1.2rem', fontSize: '0.84rem', color: '#334155', lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              {guide.steps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
            {guide.note && (
              <div style={{ fontSize: '0.76rem', color: '#475569', background: '#f8fafc', padding: '0.5rem 0.7rem', borderRadius: '10px', border: '1px solid #e2e8f0', lineHeight: 1.45 }}>
                ℹ️ {guide.note}
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.15rem' }}>
              {fallbackEnv.supportsNativePrompt && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  style={{
                    flex: 1.35,
                    padding: '0.72rem',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.86rem',
                    cursor: 'pointer',
                  }}
                >
                  🔄 רענן להתקנה מהירה
                </button>
              )}
              <button
                type="button"
                onClick={() => setFallbackEnv(null)}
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
                הבנתי, סגור
              </button>
            </div>
          </div>
        </div>,
        document.body
      );
      })()}
    </>
  );
}
