'use client';

import React from 'react';

interface FinanceActionDockProps {
  activeTab: string;
  hasScanner: boolean;
  onAddExpense: () => void;
  onOpenScanner: (mode: 'camera' | 'upload', category: 'receipt' | 'document') => void;
  onAddShelf: () => void;
}

/**
 * Apple-Style Context-Only Floating Action Pill for Finance & Settlements Spaces (Template #4).
 * Zero duplicate navigation tabs (top FinanceHub segmented bar is the single source of truth).
 * Hidden on `fileshare` and `income` where each module renders its own dedicated primary CTA.
 */
export const FinanceActionDock: React.FC<FinanceActionDockProps> = ({
  activeTab,
  hasScanner,
  onAddExpense,
  onOpenScanner,
  onAddShelf,
}) => {
  const isFinance = activeTab === 'summary' || activeTab === 'transactions' || activeTab === 'inbox';
  const isContracts = activeTab === 'contracts';
  const isDocs = activeTab === 'documents' || activeTab === 'shelves';
  const isCalendar = activeTab === 'smart_calendar';

  if (!isFinance && !isContracts && !isDocs && !isCalendar) return null;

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
      {isFinance && (
        <>
          {hasScanner ? (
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
                <span>הוצאה ידנית</span>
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
          ) : (
            <button
              type="button"
              onClick={onAddExpense}
              style={primaryPillBtn}
            >
              <span>💳</span>
              <span>הוצאה ידנית</span>
            </button>
          )}
        </>
      )}

      {isContracts && (
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('smartshare:contracts_quick_add'))}
          style={primaryPillBtn}
        >
          <span style={{ fontSize: '1.05rem', fontWeight: 900, lineHeight: 1 }}>+</span>
          <span>כרטיסייה חדשה</span>
        </button>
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
          <span>אירוע חדש</span>
        </button>
      )}
    </div>
  );
};

const primaryPillBtn: React.CSSProperties = {
  border: 'none',
  borderRadius: '999px',
  background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
  color: '#ffffff',
  padding: '0.52rem 0.95rem',
  fontSize: '0.82rem',
  fontWeight: 900,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.35rem',
  whiteSpace: 'nowrap',
  boxShadow: '0 4px 14px rgba(5, 150, 105, 0.42)',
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
  gap: '0.32rem',
  whiteSpace: 'nowrap',
};
