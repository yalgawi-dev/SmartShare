'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useSpaces } from '@/app/context/SpacesContext';

interface FinanceSettingsModalProps {
  space: any;
  onClose: () => void;
  onOpenToolsMenu: () => void;
  onOpenPartnersModal?: () => void;
}

export const FinanceSettingsModal: React.FC<FinanceSettingsModalProps> = ({
  space,
  onClose,
  onOpenToolsMenu,
  onOpenPartnersModal,
}) => {
  const router = useRouter();
  const { updateSpaceTitle, updateSpaceSettings } = useSpaces();
  const [titleInput, setTitleInput] = useState<string>(space?.title || '');
  const [titleSaved, setTitleSaved] = useState(false);
  const [enableContractLedgers, setEnableContractLedgers] = useState<boolean>(
    Boolean(space?.settings?.enableContractLedgers)
  );

  if (typeof document === 'undefined') return null;

  const handleSaveTitle = () => {
    const trimmed = titleInput.trim();
    if (!trimmed || trimmed === space?.title) return;
    updateSpaceTitle(space.id, trimmed);
    setTitleSaved(true);
    window.setTimeout(() => setTitleSaved(false), 1800);
  };

  const handleToggleContracts = () => {
    const next = !enableContractLedgers;
    setEnableContractLedgers(next);
    updateSpaceSettings(space.id, { enableContractLedgers: next });
  };

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(6px)',
        zIndex: 99995,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '0.75rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '520px',
          background: '#ffffff',
          borderRadius: '24px',
          padding: '1.25rem',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.3)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.95rem',
          maxHeight: '85dvh',
          overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 900, color: '#0f172a' }}>
              ⚙️ הגדרות מרחב התחשבנויות
            </h3>
            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>
              ניהול שם המרחב, כרטסות, שותפים ומנועים נוספים
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              border: 'none',
              background: '#f1f5f9',
              color: '#334155',
              fontSize: '1rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* Inline Space Title Editor (Rule 22: Zero window.prompt) */}
        <div
          style={{
            background: '#f8fafc',
            borderRadius: '14px',
            padding: '0.8rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <label style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1e293b' }}>
            שם המרחב
          </label>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveTitle();
              }}
              style={{
                flex: 1,
                minWidth: 0,
                padding: '0.58rem 0.75rem',
                borderRadius: '10px',
                border: '1.5px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: '0.9rem',
                fontWeight: 700,
                outline: 'none',
              }}
            />
            <button
              type="button"
              onClick={handleSaveTitle}
              disabled={!titleInput.trim() || titleInput.trim() === space?.title}
              style={{
                padding: '0.58rem 0.9rem',
                borderRadius: '10px',
                border: 'none',
                background: titleSaved
                  ? '#10b981'
                  : !titleInput.trim() || titleInput.trim() === space?.title
                    ? '#cbd5e1'
                    : '#059669',
                color: '#ffffff',
                fontSize: '0.82rem',
                fontWeight: 800,
                cursor:
                  !titleInput.trim() || titleInput.trim() === space?.title
                    ? 'default'
                    : 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {titleSaved ? '✓ נשמר' : 'שמור'}
            </button>
          </div>
        </div>

        {/* Contract Ledgers Toggle (ADR-020: Off by default, 1-tap toggle) */}
        <div
          style={{
            background: '#f8fafc',
            borderRadius: '14px',
            padding: '0.85rem',
            border: enableContractLedgers ? '1.5px solid #10b981' : '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a' }}>
              👷 כרטסות ספקים, קבלנים ולקוחות
            </div>
            <div style={{ fontSize: '0.74rem', color: '#475569', marginTop: '2px', lineHeight: 1.4 }}>
              הוסף לשונית ייעודית למעקב חוזים, תשלומים חלקיים ודרישות תשלום מול גורמים חיצוניים.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enableContractLedgers}
            onClick={handleToggleContracts}
            style={{
              width: '48px',
              height: '28px',
              borderRadius: '999px',
              border: 'none',
              background: enableContractLedgers ? '#059669' : '#cbd5e1',
              position: 'relative',
              cursor: 'pointer',
              flexShrink: 0,
              transition: 'background 0.2s ease',
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: '3px',
                right: enableContractLedgers ? '3px' : '23px',
                width: '22px',
                height: '22px',
                borderRadius: '50%',
                background: '#ffffff',
                boxShadow: '0 2px 5px rgba(0,0,0,0.2)',
                transition: 'right 0.2s ease',
              }}
            />
          </button>
        </div>

        {/* Modular Engines & Tools Manager */}
        <div
          style={{
            background: '#f0fdf4',
            borderRadius: '16px',
            padding: '0.9rem',
            border: '1px solid #bbf7d0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#064e3b' }}>
            🧩 ניהול כלים ומנועים במרחב
          </div>
          <div style={{ fontSize: '0.75rem', color: '#065f46', lineHeight: 1.45 }}>
            הוסף או הסר מנועים עצמאיים בכל רגע — יומן, מנוע הכנסות, מסמכים, שיתוף קבצים או צ׳אט.
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenToolsMenu();
            }}
            style={{
              padding: '0.72rem 1rem',
              borderRadius: '12px',
              border: 'none',
              background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
              color: '#ffffff',
              fontSize: '0.86rem',
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: '0 6px 16px rgba(5, 150, 105, 0.28)',
            }}
          >
            🧩 פתח מחסן כלים (הוסף / הסר מנועים)
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {onOpenPartnersModal && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPartnersModal();
              }}
              style={actionRowBtn}
            >
              <span>👥 ניהול שותפים ואחוזי חלוקה</span>
              <span style={{ color: '#94a3b8' }}>←</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              router.push(`/space/${space.id}/reports`);
            }}
            style={actionRowBtn}
          >
            <span>📊 מחולל דוחות וייצוא לאקסל/PDF</span>
            <span style={{ color: '#94a3b8' }}>←</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              router.push(`/space/${space.id}/settings?feature=finance`);
            }}
            style={actionRowBtn}
          >
            <span>🎛️ הגדרות מע״מ, קטגוריות והגדרות מתקדמות</span>
            <span style={{ color: '#94a3b8' }}>←</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

const actionRowBtn: React.CSSProperties = {
  padding: '0.72rem 0.95rem',
  borderRadius: '12px',
  border: '1.5px solid #cbd5e1',
  background: '#ffffff',
  color: '#0f172a',
  fontSize: '0.84rem',
  fontWeight: 800,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
};
