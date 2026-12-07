'use client';

import React from 'react';

interface CoParentingActionDockProps {
  activeTab: string;
  onAddExpense: () => void;
  onOpenScanner: (mode: 'camera' | 'upload', category: 'receipt' | 'document') => void;
  onAddShelf: () => void;
}

/**
 * Apple-Style Context-Only Floating Action Pill for Co-Parenting Spaces.
 * Zero duplicate navigation tabs (top 4-tab bar is the single source of truth for navigation).
 * Renders ONLY the 2-3 primary actions relevant to the active screen.
 */
export const CoParentingActionDock: React.FC<CoParentingActionDockProps> = ({
  activeTab,
  onAddExpense,
  onOpenScanner,
  onAddShelf,
}) => {
  if (activeTab === 'coparent_home') return null;

  const isCalendar = activeTab === 'smart_calendar';
  const isDocs = activeTab === 'documents' || activeTab === 'shelves';
  const isFinance = activeTab === 'summary' || activeTab === 'transactions';

  if (!isCalendar && !isDocs && !isFinance) return null;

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
      {isCalendar && (
        <>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_quick_add'))}
            style={primaryPillBtn}
          >
            <span style={{ fontSize: '1.05rem', fontWeight: 900, lineHeight: 1 }}>+</span>
            <span>אירוע חדש</span>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_toggle_swap'))}
            style={secondaryPillBtn}
          >
            <span>🔄</span>
            <span>החלף יום</span>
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
    </div>
  );
};

const primaryPillBtn: React.CSSProperties = {
  border: 'none',
  borderRadius: '999px',
  padding: '0.52rem 0.95rem',
  background: 'linear-gradient(135deg, #4f46e5 0%, #2563eb 100%)',
  color: '#ffffff',
  fontSize: '0.8rem',
  fontWeight: 900,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.35rem',
  whiteSpace: 'nowrap',
  boxShadow: '0 4px 12px rgba(79, 70, 229, 0.35)',
};

const secondaryPillBtn: React.CSSProperties = {
  border: '1px solid rgba(255, 255, 255, 0.18)',
  borderRadius: '999px',
  padding: '0.5rem 0.85rem',
  background: 'rgba(255, 255, 255, 0.1)',
  color: '#f8fafc',
  fontSize: '0.78rem',
  fontWeight: 800,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.3rem',
  whiteSpace: 'nowrap',
};
