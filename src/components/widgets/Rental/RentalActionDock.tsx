'use client';

import React from 'react';

interface RentalActionDockProps {
  activeTab: string;
  isLandlord: boolean;
  onAddExpense: () => void;
  onOpenScanner: (mode: 'camera' | 'upload', category: 'receipt' | 'document') => void;
  onAddShelf: () => void;
}

/**
 * Apple-Style Context-Only Floating Action Pill for Rental & Properties Spaces.
 * Zero duplicate navigation tabs (top RentalHub bar is the single source of truth).
 * Hidden on `rental_home` so nothing overlaps the home dashboard cards.
 */
export const RentalActionDock: React.FC<RentalActionDockProps> = ({
  activeTab,
  isLandlord,
  onAddExpense,
  onOpenScanner,
  onAddShelf,
}) => {
  if (activeTab === 'rental_home') return null;

  const isContracts = activeTab === 'contracts';
  const isFinance = activeTab === 'summary' || activeTab === 'transactions' || activeTab === 'inbox';
  const isDocs = activeTab === 'documents' || activeTab === 'shelves';
  const isCalendar = activeTab === 'smart_calendar';

  if (!isContracts && !isFinance && !isDocs && !isCalendar) return null;

  return (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        bottom: 'max(0.85rem, env(safe-area-inset-bottom))',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 900,
        backgroundColor: 'rgba(15, 23, 42, 0.94)',
        backdropFilter: 'blur(12px)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        borderRadius: '999px',
        padding: '0.4rem 0.55rem',
        display: 'flex',
        alignItems: 'center',
        gap: '0.4rem',
        boxShadow: '0 14px 36px rgba(15, 23, 42, 0.36)',
        maxWidth: 'calc(100vw - 1.5rem)',
      }}
    >
      {isContracts && (
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('smartshare:contracts_quick_add'))}
          style={primaryPillBtn}
        >
          <span style={{ fontSize: '1.05rem', fontWeight: 900, lineHeight: 1 }}>+</span>
          <span>{isLandlord ? 'נכס / חוזה חדש' : 'הוסף חוזה שכירות'}</span>
        </button>
      )}

      {isFinance && (
        <>
          <button
            type="button"
            onClick={() => onOpenScanner('camera', 'receipt')}
            style={primaryPillBtn}
          >
            <span>📷</span>
            <span>סרוק קבלה</span>
          </button>
          <button
            type="button"
            onClick={onAddExpense}
            style={secondaryPillBtn}
          >
            <span>💳</span>
            <span>הזנת הוצאה</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenScanner('upload', 'receipt')}
            style={secondaryPillBtn}
          >
            <span>📥</span>
            <span>ייבוא</span>
          </button>
        </>
      )}

      {isDocs && (
        <>
          <button
            type="button"
            onClick={() => onOpenScanner('camera', 'document')}
            style={primaryPillBtn}
          >
            <span>📷</span>
            <span>סרוק מסמך</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenScanner('upload', 'document')}
            style={secondaryPillBtn}
          >
            <span>📥</span>
            <span>ייבוא</span>
          </button>
          <button
            type="button"
            onClick={onAddShelf}
            style={secondaryPillBtn}
          >
            <span style={{ fontSize: '1.05rem', fontWeight: 900, lineHeight: 1 }}>+</span>
            <span>תיקייה</span>
          </button>
        </>
      )}

      {isCalendar && (
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_quick_add'))}
          style={primaryPillBtn}
        >
          <span style={{ fontSize: '1.05rem', fontWeight: 900, lineHeight: 1 }}>+</span>
          <span>תזכורת / אירוע חדש</span>
        </button>
      )}
    </div>
  );
};

const primaryPillBtn: React.CSSProperties = {
  border: 'none',
  borderRadius: '999px',
  background: 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)',
  color: '#ffffff',
  padding: '0.52rem 0.95rem',
  fontSize: '0.82rem',
  fontWeight: 900,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.35rem',
  whiteSpace: 'nowrap',
  boxShadow: '0 4px 14px rgba(15, 118, 110, 0.42)',
};

const secondaryPillBtn: React.CSSProperties = {
  border: '1px solid rgba(255, 255, 255, 0.16)',
  borderRadius: '999px',
  backgroundColor: 'rgba(255, 255, 255, 0.1)',
  color: '#f8fafc',
  padding: '0.5rem 0.82rem',
  fontSize: '0.8rem',
  fontWeight: 800,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.3rem',
  whiteSpace: 'nowrap',
};
