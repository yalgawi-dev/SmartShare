'use client';

import React, { useState } from 'react';

interface GuestIdentityGateCardProps {
  spaceTitle: string;
  spaceLogoUrl?: string;
  itemName: string;
  itemType: 'file' | 'folder';
  initialProfession?: string;
  onSubmit: (guest: { name: string; phone: string; profession?: string; acceptedTermsAt: number }) => Promise<void> | void;
}

/** Universal role chips suitable for ANY industry.
 * Selecting 'בעל מקצוע / ספק' or 'אחר' prompts for the specific profession (e.g. "חשמלאי", "עו״ד")
 * so the owner ALWAYS sees the guest's real profession instead of a generic label! */
const UNIVERSAL_ROLES = [
  { label: 'בעל מקצוע / ספק', requiresSpecificInput: true },
  { label: 'לקוח / מזמין', requiresSpecificInput: false },
  { label: 'שותף / נציג', requiresSpecificInput: false },
  { label: 'אחר', requiresSpecificInput: true },
] as const;

export function GuestIdentityGateCard({
  spaceTitle,
  spaceLogoUrl,
  itemName,
  itemType,
  initialProfession = '',
  onSubmit,
}: GuestIdentityGateCardProps) {
  const cleanInitialProf = initialProfession.trim();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [profession, setProfession] = useState(cleanInitialProf);
  const [selectedRoleChip, setSelectedRoleChip] = useState<string>(cleanInitialProf ? '' : 'בעל מקצוע / ספק');
  const [isEditingProfession, setIsEditingProfession] = useState(!cleanInitialProf);
  const professionInputRef = React.useRef<HTMLInputElement | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showTermsPreview, setShowTermsPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanProfession = profession.trim();
    const digits = cleanPhone.replace(/\D/g, '');

    if (cleanName.length < 2) {
      setError('אנא הזן שם מלא או שם עסק (לפחות 2 תווים).');
      return;
    }
    if (cleanProfession.length < 2 || cleanProfession === 'בעל מקצוע / ספק' || cleanProfession === 'בעל מקצוע / נותן שירות') {
      setError('אנא ציין את המקצוע / תחום המדויק שלך (למשל: חשמלאי, אינסטלטור, אדריכל, עו"ד...).');
      professionInputRef.current?.focus();
      return;
    }
    if (digits.length < 9 || digits.length > 15) {
      setError('אנא הזן מספר טלפון תקין (9–10 ספרות).');
      return;
    }
    if (!acceptedTerms) {
      setError('יש לסמן אישור תנאי שימוש ומדיניות פרטיות כדי להמשיך.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        name: cleanName,
        phone: cleanPhone,
        profession: cleanProfession,
        acceptedTermsAt: Date.now(),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        direction: 'rtl',
        background: 'linear-gradient(145deg, #070d1f 0%, #0f1e45 55%, #1d4ed8 100%)',
        padding: '1.5rem 1.15rem 8rem 1.15rem',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          background: '#ffffff',
          width: '100%',
          maxWidth: '400px',
          borderRadius: '28px',
          padding: '1.75rem 1.5rem',
          boxShadow: '0 28px 60px -12px rgba(0, 0, 0, 0.45)',
          textAlign: 'center',
        }}
      >
        {/* Apple-Style Brand Continuity Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.55rem',
            marginBottom: '0.9rem',
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '13px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              flexShrink: 0,
            }}
          >
            <img
              src={spaceLogoUrl || '/myspace_logo.png'}
              alt={spaceTitle || 'MySpace'}
              style={{ width: '38px', height: '38px', objectFit: 'contain', borderRadius: '9px' }}
            />
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb' }}>
              MySpace • שיתוף מאובטח
            </div>
            <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.2 }}>
              {spaceTitle || itemName}
            </div>
          </div>
        </div>

        <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900, color: '#0f172a' }}>
          זיהוי מהיר לצפייה
        </h2>
        <p style={{ margin: '0.32rem 0 1rem 0', fontSize: '0.79rem', color: '#64748b', lineHeight: 1.45 }}>
          הזנה חד-פעמית בלבד • <strong style={{ color: '#0f172a' }}>ללא סיסמה וללא קוד</strong>
        </p>

        <form onSubmit={handleFormSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', textAlign: 'right' }}>
          {/* Smart Prefilled Campaign Pill OR Universal Role Selector */}
          {!isEditingProfession && profession.trim() ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                padding: '0.52rem 0.78rem',
                borderRadius: '13px',
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
              }}
            >
              <span
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  color: '#1e40af',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                🏷️ תחום: {profession}
              </span>
              <button
                type="button"
                onClick={() => setIsEditingProfession(true)}
                style={{
                  background: '#ffffff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '8px',
                  color: '#2563eb',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  padding: '3px 8px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                שנה תחום
              </button>
            </div>
          ) : (
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                תחום / תפקיד *
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBottom: '0.4rem' }}>
                {UNIVERSAL_ROLES.map(({ label: roleLabel, requiresSpecificInput }) => {
                  const active = selectedRoleChip === roleLabel || (!requiresSpecificInput && profession.trim() === roleLabel);
                  return (
                    <button
                      key={roleLabel}
                      type="button"
                      onClick={() => {
                        setSelectedRoleChip(roleLabel);
                        if (requiresSpecificInput) {
                          if (UNIVERSAL_ROLES.some((r) => r.label === profession.trim())) {
                            setProfession('');
                          }
                          setTimeout(() => professionInputRef.current?.focus(), 20);
                        } else {
                          setProfession(roleLabel);
                        }
                        if (error) setError(null);
                      }}
                      style={{
                        padding: '0.28rem 0.6rem',
                        borderRadius: '999px',
                        border: active ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                        background: active ? '#eff6ff' : '#f8fafc',
                        color: active ? '#1d4ed8' : '#475569',
                        fontSize: '0.71rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {roleLabel}
                    </button>
                  );
                })}
              </div>
              <input
                ref={professionInputRef}
                type="text"
                required
                placeholder="איזה מקצוע / תחום? (למשל: חשמלאי, אינסטלטור, עו״ד, שוכר...)"
                value={profession}
                onChange={(e) => {
                  setProfession(e.target.value);
                  if (error) setError(null);
                }}
                style={{
                  width: '100%',
                  padding: '0.64rem 0.8rem',
                  borderRadius: '12px',
                  border: profession.trim() ? '1.5px solid #2563eb' : '1.5px solid #cbd5e1',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  boxSizing: 'border-box',
                  outline: 'none',
                }}
              />
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '0.28rem' }}>
              שם מלא / שם עסק *
            </label>
            <input
              type="text"
              autoFocus
              required
              placeholder="למשל: אבי כהן"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              style={{
                width: '100%',
                padding: '0.68rem 0.82rem',
                borderRadius: '12px',
                border: '1.5px solid #cbd5e1',
                fontSize: '0.9rem',
                fontWeight: 600,
                boxSizing: 'border-box',
                outline: 'none',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '0.28rem' }}>
              מספר טלפון *
            </label>
            <input
              type="tel"
              inputMode="tel"
              dir="ltr"
              required
              placeholder="050-0000000"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (error) setError(null);
              }}
              style={{
                width: '100%',
                padding: '0.68rem 0.82rem',
                borderRadius: '12px',
                border: '1.5px solid #cbd5e1',
                fontSize: '0.93rem',
                fontWeight: 700,
                textAlign: 'left',
                boxSizing: 'border-box',
                outline: 'none',
              }}
            />
          </div>

          {/* Compact Legal Terms & Privacy Consent */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.55rem 0.68rem' }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem', cursor: 'pointer', fontSize: '0.73rem', color: '#334155', lineHeight: 1.45 }}>
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  setAcceptedTerms(e.target.checked);
                  if (error) setError(null);
                }}
                style={{ marginTop: '2px', accentColor: '#2563eb', width: '16px', height: '16px', flexShrink: 0 }}
              />
              <span>
                אני מסכים/ה{' '}
                <button
                  type="button"
                  onClick={() => setShowTermsPreview((v) => !v)}
                  style={{ border: 'none', background: 'none', padding: 0, color: '#2563eb', fontWeight: 800, textDecoration: 'underline', cursor: 'pointer', fontSize: '0.73rem' }}
                >
                  לתנאי השימוש ומדיניות הפרטיות
                </button>{' '}
                ולשמירת פרטי הקשר לצורך תיאום ומעקב. *
              </span>
            </label>
            {showTermsPreview && (
              <div style={{ marginTop: '0.45rem', paddingTop: '0.45rem', borderTop: '1px dashed #cbd5e1', fontSize: '0.7rem', color: '#475569', lineHeight: 1.48 }}>
                הפרטים שתזין ומועדי הצפייה במסמכים נשמרים בצורה מאובטחת ב-MySpace, חשופים לבעל המרחב ששיתף איתך את הקישור, וניתן לבקש הסרה בכל עת.
              </div>
            )}
          </div>

          {error && (
            <div
              style={{
                fontSize: '0.76rem',
                color: '#dc2626',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '10px',
                padding: '0.42rem 0.6rem',
                fontWeight: 700,
                textAlign: 'center',
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            style={{
              width: '100%',
              marginTop: '0.15rem',
              padding: '0.84rem 1rem',
              borderRadius: '14px',
              border: 'none',
              background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: '0.94rem',
              cursor: submitting ? 'wait' : 'pointer',
              boxShadow: '0 10px 24px rgba(37, 99, 235, 0.34)',
            }}
          >
            {submitting
              ? '⏳ פותח...'
              : itemType === 'folder'
              ? '🔓 צפה בקבצים עכשיו'
              : '🔓 צפה במסמך עכשיו'}
          </button>
        </form>
      </div>
    </div>
  );
}
