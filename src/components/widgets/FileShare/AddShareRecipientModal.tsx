'use client';

import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { RecipientRole } from '@/utils/fileShareUtils';
import type { SavedShareContact } from '@/utils/shareContactsStore';
import { filterAndSortContacts } from '@/utils/contactSearch';
import { useHardwareBack } from '@/hooks/useHardwareBack';

interface AddShareRecipientModalProps {
  isOpen: boolean;
  onClose: () => void;
  savedContacts: SavedShareContact[];
  name: string;
  setName: (v: string) => void;
  profession: string;
  setProfession: (v: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  email: string;
  setEmail: (v: string) => void;
  role: RecipientRole;
  setRole: (v: RecipientRole) => void;
  publicMessage: string;
  setPublicMessage: (v: string) => void;
  internalNote: string;
  setInternalNote: (v: string) => void;
  onSubmit: () => Promise<void> | void;
  onQuickSelectSavedContact?: (c: SavedShareContact) => void;
}

const QUICK_PROFESSIONS = [
  'חשמלאי',
  'גבס / שיפוץ',
  'אינסטלטור',
  'אלומיניום',
  'צבעי',
  'אדריכל',
  'קבלן',
  'לקוח',
  'אחר',
];

const ROLE_OPTIONS: Array<{ id: RecipientRole; label: string }> = [
  { id: 'provider', label: 'קבלן / בעל מקצוע' },
  { id: 'client', label: 'לקוח' },
  { id: 'general', label: 'שותף / כללי' },
];

/**
 * Dedicated Apple-style Modal for adding a new share recipient.
 * Eliminates inline form clutter, keeps Phone & Email immediately visible above the Submit button,
 * and gives clear active inline validation (never silently disabled!).
 */
export function AddShareRecipientModal({
  isOpen,
  onClose,
  savedContacts,
  name,
  setName,
  profession,
  setProfession,
  phone,
  setPhone,
  email,
  setEmail,
  role,
  setRole,
  publicMessage,
  setPublicMessage,
  internalNote,
  setInternalNote,
  onSubmit,
  onQuickSelectSavedContact,
}: AddShareRecipientModalProps) {
  const [showNotes, setShowNotes] = useState(false);
  const [validationError, setValidationError] = useState<{ field: 'name' | 'profession' | 'email'; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const professionInputRef = useRef<HTMLInputElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useHardwareBack(isOpen, onClose, 'add_share_recipient_modal');

  const inlineMatches = useMemo(() => {
    if (name.trim().length < 2) return [];
    return filterAndSortContacts(savedContacts || [], name).slice(0, 4);
  }, [savedContacts, name]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanProf = profession.trim();
    const cleanEmail = email.trim();

    if (!cleanName) {
      setValidationError({ field: 'name', message: 'נא להזין את שם הנמען.' });
      nameInputRef.current?.focus();
      return;
    }
    if (!cleanProf) {
      setValidationError({ field: 'profession', message: 'נא להקליד או לבחור מקצוע / עיסוק (למשל: חשמלאי, אדריכל, לקוח).' });
      professionInputRef.current?.focus();
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setValidationError({ field: 'email', message: 'כתובת האימייל אינה תקינה (למשל: name@gmail.com).' });
      emailInputRef.current?.focus();
      return;
    }

    setValidationError(null);
    setSaving(true);
    try {
      await onSubmit();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483644,
        background: 'rgba(15, 23, 42, 0.62)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.85rem',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <form
        onSubmit={handleConfirm}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '460px',
          maxHeight: '90dvh',
          background: '#ffffff',
          borderRadius: '24px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Clean Apple Header */}
        <div
          style={{
            padding: '1rem 1.15rem',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#f8fafc',
          }}
        >
          <div>
            <div style={{ fontSize: '1.02rem', fontWeight: 900, color: '#0f172a' }}>
              ➕ הוספת נמען חדש לשיתוף
            </div>
            <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
              הזן פרטים פעם אחת — וקבל שליחה ישירה בוואטסאפ או במייל
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור"
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: 'none',
              background: '#e2e8f0',
              color: '#334155',
              fontWeight: 900,
              fontSize: '1rem',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div
          style={{
            padding: '1rem 1.15rem',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
          }}
        >
          {/* 1. Recipient Name */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1e293b' }}>
              1. שם הנמען <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              ref={nameInputRef}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (validationError?.field === 'name') setValidationError(null);
              }}
              placeholder="למשל: משה כהן / אפרת אדריכלות"
              autoFocus
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '0.7rem 0.85rem',
                borderRadius: '12px',
                border: validationError?.field === 'name' ? '2px solid #dc2626' : '1.5px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: '0.92rem',
                fontWeight: 600,
                outline: 'none',
              }}
            />
            {validationError?.field === 'name' && (
              <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#dc2626' }}>
                ⚠️ {validationError.message}
              </div>
            )}

            {/* Live Autocomplete from Saved Directory */}
            {inlineMatches.length > 0 && (
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                {inlineMatches.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setName(c.name);
                      if (c.phone) setPhone(c.phone);
                      if (c.email) setEmail(c.email);
                      if (c.profession) setProfession(c.profession);
                      if (c.role) setRole(c.role);
                      if (onQuickSelectSavedContact && c.profession) {
                        onQuickSelectSavedContact(c);
                        onClose();
                      }
                    }}
                    style={{
                      padding: '0.28rem 0.6rem',
                      borderRadius: '999px',
                      border: '1px solid #bfdbfe',
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    📇 {c.name}{c.profession ? ` (${c.profession})` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. Profession (Mandatory with 1-Tap Chips) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1e293b' }}>
              2. מקצוע / עיסוק <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              ref={professionInputRef}
              type="text"
              value={profession}
              onChange={(e) => {
                setProfession(e.target.value);
                if (validationError?.field === 'profession') setValidationError(null);
              }}
              placeholder="הקלד או בחר מהכפתורים למטה (למשל: חשמלאי, לקוח)"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '0.7rem 0.85rem',
                borderRadius: '12px',
                border: validationError?.field === 'profession' ? '2px solid #dc2626' : '1.5px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: '0.9rem',
                fontWeight: 600,
                outline: 'none',
              }}
            />
            {validationError?.field === 'profession' && (
              <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#dc2626' }}>
                ⚠️ {validationError.message}
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.1rem' }}>
              {QUICK_PROFESSIONS.map((prof) => {
                const active = profession.trim() === prof;
                return (
                  <button
                    key={prof}
                    type="button"
                    onClick={() => {
                      setProfession(prof);
                      if (validationError?.field === 'profession') setValidationError(null);
                    }}
                    style={{
                      padding: '0.32rem 0.65rem',
                      borderRadius: '999px',
                      border: active ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                      background: active ? '#eff6ff' : '#f8fafc',
                      color: active ? '#1d4ed8' : '#334155',
                      fontSize: '0.76rem',
                      fontWeight: active ? 800 : 600,
                      cursor: 'pointer',
                    }}
                  >
                    🏷️ {prof}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Contact Channels (Phone + Email — ALWAYS visible, zero hidden clicks!) */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '14px',
              padding: '0.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1e293b' }}>
              3. פרטי שליחה (אופציונלי — וואטסאפ ו/או מייל)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <label style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>
                  📱 טלפון (לוואטסאפ ישיר)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="050-1234567"
                  dir="ltr"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.62rem 0.78rem',
                    borderRadius: '10px',
                    border: '1.5px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: '0.9rem',
                    textAlign: 'right',
                    outline: 'none',
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <label style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>
                  📧 אימייל (לשליחה במייל)
                </label>
                <input
                  ref={emailInputRef}
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (validationError?.field === 'email') setValidationError(null);
                  }}
                  placeholder="name@example.com"
                  dir="ltr"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.62rem 0.78rem',
                    borderRadius: '10px',
                    border: validationError?.field === 'email' ? '2px solid #dc2626' : '1.5px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: '0.9rem',
                    textAlign: 'right',
                    outline: 'none',
                  }}
                />
                {validationError?.field === 'email' && (
                  <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#dc2626' }}>
                    ⚠️ {validationError.message}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4. Role Pills */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1e293b' }}>
              4. תפקיד הנמען
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.35rem' }}>
              {ROLE_OPTIONS.map((opt) => {
                const active = role === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRole(opt.id)}
                    style={{
                      padding: '0.5rem 0.35rem',
                      borderRadius: '10px',
                      border: active ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                      background: active ? '#eef2ff' : '#ffffff',
                      color: active ? '#3730a3' : '#475569',
                      fontSize: '0.76rem',
                      fontWeight: active ? 800 : 600,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Optional Personal Message & Internal Note */}
          <div>
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: '#4f46e5',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {showNotes ? '▲ הסתר הודעה והערה אישית' : '+ הוסף הודעה אישית או הערה פנימית (אופציונלי)'}
            </button>
            {showNotes && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.45rem' }}>
                <input
                  type="text"
                  value={publicMessage}
                  onChange={(e) => setPublicMessage(e.target.value)}
                  placeholder="✉️ הודעה אישית שתוצג לנמען בדף השיתוף"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.58rem 0.75rem',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.84rem',
                  }}
                />
                <input
                  type="text"
                  value={internalNote}
                  onChange={(e) => setInternalNote(e.target.value)}
                  placeholder="🔒 הערה פנימית פרטית (רק לעיניך)"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.58rem 0.75rem',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.84rem',
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Sticky Bottom Action Bar (ALWAYS below all fields!) */}
        <div
          style={{
            padding: '0.85rem 1.15rem',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            gap: '0.55rem',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '0.78rem 1rem',
              borderRadius: '12px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#475569',
              fontWeight: 800,
              fontSize: '0.88rem',
              cursor: 'pointer',
            }}
          >
            ביטול
          </button>
          <button
            type="submit"
            disabled={saving}
            style={{
              flex: 1,
              padding: '0.78rem 1rem',
              borderRadius: '12px',
              border: 'none',
              background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: '0.94rem',
              cursor: saving ? 'wait' : 'pointer',
              boxShadow: '0 6px 18px rgba(37, 99, 235, 0.28)',
            }}
          >
            {saving ? 'מוסיף נמען...' : '✅ הוסף נמען וחזור לרשימה'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
