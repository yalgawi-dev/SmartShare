'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import { useSpaces } from '@/app/context/SpacesContext';

export function isMissingProfileName(realName?: string | null): boolean {
  const clean = (realName || '').trim();
  return !clean || clean === 'אורח' || clean === 'אורח אנונימי' || clean === 'אורח ללא הזדהות';
}

/**
 * Gentle, non-jarring modal shown when a signed-in user hasn't entered their display name yet
 * (or has a legacy 'אורח' placeholder). Pre-fills their name if already known from a Space invite,
 * and reassures them that it can always be edited later in Settings.
 */
export const PendingNameModal: React.FC = () => {
  const { user, updateProfile } = useAuth();
  const { spaces } = useSpaces();

  // Attempt to pre-fill from any Space where this user is already listed by userId or phone
  const suggestedName = useMemo(() => {
    if (!user) return '';
    const normPhone = (p?: string) => (p || '').replace(/\D/g, '').slice(-9);
    const myPhone9 = normPhone(user.phone);
    for (const sp of spaces || []) {
      for (const m of (sp as any)?.members || []) {
        const idMatch = m?.userId && m.userId === user.id;
        const phoneMatch = myPhone9.length >= 7 && normPhone(m?.phone) === myPhone9;
        if ((idMatch || phoneMatch) && !isMissingProfileName(m?.name)) {
          return String(m.name).trim();
        }
      }
    }
    return '';
  }, [user, spaces]);

  const [nameInput, setNameInput] = useState('');
  const hasAutoFilledRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  // Pre-fill suggestedName ONCE ONLY — never re-fill when the user clears the input!
  useEffect(() => {
    if (!hasAutoFilledRef.current && suggestedName) {
      hasAutoFilledRef.current = true;
      setNameInput(suggestedName);
    }
  }, [suggestedName]);

  if (!user || !isMissingProfileName(user.realName)) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameInput.trim();
    if (clean.length < 2) {
      setErrorMsg('נא להזין שם מלא (לפחות 2 תווים) כדי ששותפים יזהו אותך.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    try {
      const words = clean.split(/\s+/).filter(Boolean);
      const bestNickname = words.find((w) => w.length >= 2) || words[0] || clean;
      updateProfile({
        realName: clean,
        nickname: bestNickname,
      });
      // Immediately guide the new user through App Icon Installation (Android 1-Tap / iOS visual guide)
      // right after they finish entering their name, unless already running as installed PWA!
      if (typeof window !== 'undefined') {
        const isStandalone =
          window.matchMedia?.('(display-mode: standalone)').matches ||
          (window.navigator as any).standalone === true;
        if (!isStandalone) {
          window.setTimeout(() => {
            window.dispatchEvent(new Event('trigger-pwa-install'));
          }, 800);
        }
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100000,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <form
        onSubmit={handleSave}
        style={{
          width: '100%',
          maxWidth: '400px',
          background: '#ffffff',
          borderRadius: '22px',
          padding: '1.5rem',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.28)',
          border: '1px solid #e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
          textAlign: 'right',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, #4f46e5, #6366f1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.35rem',
              flexShrink: 0,
            }}
          >
            👋
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900, color: '#0f172a' }}>
              שמנו לב שטרם הזנת את שמך
            </h2>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.82rem', color: '#64748b', lineHeight: 1.4 }}>
              הזן איך תרצה ששותפים יראו אותך במרחבים ובהודעות.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <label
            htmlFor="pending-profile-name-input"
            style={{ fontSize: '0.82rem', fontWeight: 800, color: '#334155' }}
          >
            שם מלא
          </label>
          <div style={{ position: 'relative', width: '100%' }}>
            <input
              id="pending-profile-name-input"
              name="smartshare_custom_display_name"
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              value={nameInput}
              onChange={(e) => {
                hasAutoFilledRef.current = true;
                setNameInput(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="לדוגמה: טלי כאכון"
              style={{
                width: '100%',
                padding: '0.78rem 0.9rem 0.78rem 2.4rem',
                borderRadius: '12px',
                border: errorMsg ? '1.5px solid #ef4444' : '1.5px solid #cbd5e1',
                fontSize: '0.98rem',
                fontWeight: 600,
                color: '#0f172a',
                background: '#f8fafc',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            {nameInput && (
              <button
                type="button"
                aria-label="נקה שם"
                onClick={() => {
                  hasAutoFilledRef.current = true;
                  setNameInput('');
                  if (errorMsg) setErrorMsg('');
                }}
                style={{
                  position: 'absolute',
                  left: '0.55rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  border: 'none',
                  background: '#e2e8f0',
                  color: '#475569',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                ✕
              </button>
            )}
          </div>
          {errorMsg && (
            <span style={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 700 }}>
              {errorMsg}
            </span>
          )}
        </div>

        <div
          style={{
            background: '#f1f5f9',
            borderRadius: '10px',
            padding: '0.55rem 0.75rem',
            fontSize: '0.76rem',
            color: '#475569',
            lineHeight: 1.45,
          }}
        >
          ⚙️ <strong>לידיעתך:</strong> תמיד תוכל לערוך או לשנות את השם שלך בהמשך במסך ההגדרות.
        </div>

        <button
          type="submit"
          disabled={saving}
          style={{
            width: '100%',
            padding: '0.82rem',
            borderRadius: '14px',
            border: 'none',
            background: 'linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)',
            color: '#ffffff',
            fontSize: '0.96rem',
            fontWeight: 800,
            cursor: saving ? 'not-allowed' : 'pointer',
            boxShadow: '0 8px 20px rgba(79, 70, 229, 0.28)',
          }}
        >
          {saving ? 'שומר...' : 'שמור והמשך ✨'}
        </button>
      </form>
    </div>
  );
};
