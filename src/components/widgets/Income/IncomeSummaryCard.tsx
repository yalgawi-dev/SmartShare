'use client';

import React from 'react';
import type { MonthlyIncomeSummary } from '@/types/income';

const HEBREW_MONTHS = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];

interface IncomeSummaryCardProps {
  monthMode: 'month' | 'all';
  viewYear: number;
  viewMonth: number; // 0..11
  summary: MonthlyIncomeSummary;
  onShiftMonth: (delta: number) => void;
  onToggleMonthMode: () => void;
  onOpenAdd: () => void;
}

const fmtCurrency = (val: number) =>
  `₪${Math.round(val).toLocaleString('he-IL')}`;

export const IncomeSummaryCard: React.FC<IncomeSummaryCardProps> = ({
  monthMode,
  viewYear,
  viewMonth,
  summary,
  onShiftMonth,
  onToggleMonthMode,
  onOpenAdd,
}) => {
  const hasNetCashflow = typeof summary.netCashflow === 'number';
  const netPositive = (summary.netCashflow ?? 0) >= 0;

  return (
    <div
      style={{
        background: 'linear-gradient(145deg, #065f46 0%, #047857 55%, #059669 100%)',
        borderRadius: '22px',
        padding: '1.05rem 1.1rem',
        color: '#ffffff',
        boxShadow: '0 14px 32px rgba(4, 120, 87, 0.24)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
      }}
    >
      {/* Top Row: Month Switcher + Add CTA */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
          {monthMode === 'month' && (
            <button
              type="button"
              onClick={() => onShiftMonth(-1)}
              aria-label="חודש קודם"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '9px',
                border: '1px solid rgba(255,255,255,0.28)',
                background: 'rgba(255,255,255,0.14)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.72rem',
                cursor: 'pointer',
              }}
            >
              ▶
            </button>
          )}
          <span style={{ fontSize: '0.96rem', fontWeight: 900, whiteSpace: 'nowrap' }}>
            {monthMode === 'all' ? '📊 כל התקופות' : `${HEBREW_MONTHS[viewMonth]} ${viewYear}`}
          </span>
          {monthMode === 'month' && (
            <button
              type="button"
              onClick={() => onShiftMonth(1)}
              aria-label="חודש הבא"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '9px',
                border: '1px solid rgba(255,255,255,0.28)',
                background: 'rgba(255,255,255,0.14)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.72rem',
                cursor: 'pointer',
              }}
            >
              ◀
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMonthMode}
            style={{
              padding: '0.24rem 0.55rem',
              borderRadius: '999px',
              border: '1px solid rgba(255,255,255,0.32)',
              background: 'rgba(255,255,255,0.16)',
              color: '#ffffff',
              fontSize: '0.7rem',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {monthMode === 'all' ? 'לפי חודש' : 'כל הזמנים'}
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenAdd}
          style={{
            padding: '0.45rem 0.85rem',
            borderRadius: '12px',
            border: 'none',
            background: '#ffffff',
            color: '#065f46',
            fontWeight: 900,
            fontSize: '0.82rem',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(0,0,0,0.14)',
            whiteSpace: 'nowrap',
          }}
        >
          + הוסף הכנסה
        </button>
      </div>

      {/* Main KPI Grid: Received vs Expected */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
        <div
          style={{
            background: 'rgba(255,255,255,0.14)',
            borderRadius: '14px',
            padding: '0.7rem 0.8rem',
            border: '1px solid rgba(255,255,255,0.2)',
          }}
        >
          <div style={{ fontSize: '0.72rem', opacity: 0.9, fontWeight: 700 }}>
            ✅ התקבל בפועל ({summary.receivedCount})
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 900, marginTop: '0.18rem', letterSpacing: '-0.02em' }}>
            {fmtCurrency(summary.receivedTotal)}
          </div>
        </div>

        <div
          style={{
            background: 'rgba(255,255,255,0.1)',
            borderRadius: '14px',
            padding: '0.7rem 0.8rem',
            border: '1px solid rgba(255,255,255,0.16)',
          }}
        >
          <div style={{ fontSize: '0.72rem', opacity: 0.9, fontWeight: 700 }}>
            ⏳ צפוי להיכנס ({summary.expectedCount})
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 900, marginTop: '0.18rem', letterSpacing: '-0.02em' }}>
            {fmtCurrency(summary.expectedTotal)}
          </div>
        </div>
      </div>

      {/* Optional Puzzle-Piece Cashflow Strip (ONLY rendered when Finance is also active in this Space!) */}
      {hasNetCashflow && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            padding: '0.55rem 0.78rem',
            borderRadius: '12px',
            background: 'rgba(0,0,0,0.18)',
            border: '1px solid rgba(255,255,255,0.16)',
            fontSize: '0.78rem',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontWeight: 700, opacity: 0.92 }}>
            ⚖️ תזרים נטו (מול {fmtCurrency(summary.monthlyExpenses || 0)} הוצאות):
          </span>
          <span
            style={{
              fontWeight: 900,
              fontSize: '0.9rem',
              padding: '2px 9px',
              borderRadius: '999px',
              background: netPositive ? '#d1fae5' : '#fee2e2',
              color: netPositive ? '#065f46' : '#991b1b',
            }}
          >
            {netPositive ? '+' : '-'}
            {fmtCurrency(Math.abs(summary.netCashflow || 0))}
          </span>
        </div>
      )}
    </div>
  );
};
