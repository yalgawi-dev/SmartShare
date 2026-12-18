'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { HEBREW_DAYS_FULL, HEBREW_MONTHS, parseYMD } from '@/utils/calendarCustodyEngine';

export interface MoveLayerOption {
  id: string;
  title: string;
  icon?: string;
}

interface CalendarMoveEventSheetProps {
  eventTitle: string;
  currentDate: string;
  currentLayerId: string;
  targetDate: string;
  targetLayerId: string;
  layerOptions: MoveLayerOption[];
  busy: boolean;
  onChangeTargetDate: (ymd: string) => void;
  onChangeTargetLayer: (layerId: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

function shiftYmd(baseYmd: string, deltaDays: number): string {
  const dt = parseYMD(baseYmd);
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortHebrewDate(ymd: string): string {
  try {
    const dt = parseYMD(ymd);
    return `יום ${HEBREW_DAYS_FULL[dt.getDay()]}, ${dt.getDate()} ב${HEBREW_MONTHS[dt.getMonth()]}`;
  } catch {
    return ymd;
  }
}

/**
 * Apple HIG Bottom Sheet for rescheduling or moving a calendar event across layers (Rule 6, 8, 13).
 * Quick-date pills SELECT the target date (never teleporting the event on an accidental tap!).
 * Renders above floating assistant bubbles via portal (`zIndex: 100065`).
 */
export const CalendarMoveEventSheet: React.FC<CalendarMoveEventSheetProps> = ({
  eventTitle,
  currentDate,
  currentLayerId,
  targetDate,
  targetLayerId,
  layerOptions,
  busy,
  onChangeTargetDate,
  onChangeTargetLayer,
  onConfirm,
  onClose,
}) => {
  useHardwareBack(true, onClose, 'calendar_move_event_sheet');

  if (typeof document === 'undefined') return null;

  const canMoveLayer = layerOptions.length > 1;
  const hasAnyChange =
    Boolean(targetDate && targetDate !== currentDate) ||
    Boolean(canMoveLayer && targetLayerId && targetLayerId !== currentLayerId);

  const quickPresets = [
    { label: 'יום קודם', ymd: shiftYmd(currentDate, -1) },
    { label: 'מחר (+1)', ymd: shiftYmd(currentDate, 1) },
    { label: 'עוד יומיים (+2)', ymd: shiftYmd(currentDate, 2) },
    { label: 'עוד שבוע (+7)', ymd: shiftYmd(currentDate, 7) },
  ];

  return createPortal(
    <div
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000015,
        background: 'rgba(15, 23, 42, 0.48)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '520px',
          background: '#f8fafc',
          borderTopLeftRadius: '24px',
          borderTopRightRadius: '24px',
          boxShadow: '0 -12px 40px rgba(15, 23, 42, 0.25)',
          overflow: 'hidden',
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        }}
      >
        {/* Apple Sticky Sheet Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.85rem 1rem',
            background: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#64748b',
              fontSize: '0.88rem',
              fontWeight: 700,
              cursor: 'pointer',
              padding: '0.2rem 0.35rem',
            }}
          >
            ביטול
          </button>
          <div style={{ textAlign: 'center', minWidth: 0, flex: 1, padding: '0 0.5rem' }}>
            <div style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a' }}>
              📅 העברת אירוע
            </div>
            <div
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#64748b',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {eventTitle}
            </div>
          </div>
          <button
            type="button"
            disabled={busy || !hasAnyChange}
            onClick={onConfirm}
            style={{
              border: 'none',
              background: hasAnyChange ? '#2563eb' : '#e2e8f0',
              color: hasAnyChange ? '#ffffff' : '#94a3b8',
              fontSize: '0.84rem',
              fontWeight: 900,
              padding: '0.38rem 0.85rem',
              borderRadius: '999px',
              cursor: busy ? 'wait' : hasAnyChange ? 'pointer' : 'not-allowed',
            }}
          >
            {busy ? 'מעביר...' : 'העבר'}
          </button>
        </div>

        {/* Sheet Body */}
        <div style={{ padding: '0.95rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* Quick Date Selection (Selects ONLY — never moves until user taps "העבר"!) */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              padding: '0.78rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#334155' }}>תאריך יעד</span>
              <span style={{ fontSize: '0.75rem', fontWeight: 900, color: targetDate !== currentDate ? '#2563eb' : '#64748b' }}>
                {formatShortHebrewDate(targetDate || currentDate)}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem' }}>
              {quickPresets.map((q) => {
                const selected = targetDate === q.ymd;
                return (
                  <button
                    key={q.label}
                    type="button"
                    disabled={busy}
                    onClick={() => onChangeTargetDate(q.ymd)}
                    style={{
                      padding: '0.45rem 0.25rem',
                      borderRadius: '11px',
                      border: selected ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                      background: selected ? '#eff6ff' : '#f8fafc',
                      color: selected ? '#1d4ed8' : '#334155',
                      fontSize: '0.73rem',
                      fontWeight: selected ? 900 : 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {q.label}
                  </button>
                );
              })}
            </div>

            <input
              type="date"
              value={targetDate}
              onChange={(e) => onChangeTargetDate(e.target.value)}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '0.52rem 0.7rem',
                borderRadius: '11px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                color: '#0f172a',
                fontSize: '0.88rem',
                fontWeight: 800,
              }}
            />
          </div>

          {/* Layer Selector */}
          {canMoveLayer && (
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                border: '1px solid #e2e8f0',
                padding: '0.78rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#334155' }}>📚 שכבת יומן</span>
              <select
                value={targetLayerId}
                onChange={(e) => onChangeTargetLayer(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.52rem 0.7rem',
                  borderRadius: '11px',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#0f172a',
                  fontSize: '0.86rem',
                  fontWeight: 800,
                }}
              >
                {layerOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.icon || '📅'} {opt.title}
                    {opt.id === currentLayerId ? ' (נוכחי)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Primary Confirm CTA */}
          <button
            type="button"
            disabled={busy || !hasAnyChange}
            onClick={onConfirm}
            style={{
              width: '100%',
              padding: '0.75rem',
              borderRadius: '14px',
              border: 'none',
              background: hasAnyChange ? 'linear-gradient(135deg, #2563eb, #4f46e5)' : '#cbd5e1',
              color: '#ffffff',
              fontSize: '0.92rem',
              fontWeight: 900,
              cursor: busy ? 'wait' : hasAnyChange ? 'pointer' : 'not-allowed',
              boxShadow: hasAnyChange ? '0 8px 20px rgba(37, 99, 235, 0.25)' : 'none',
            }}
          >
            {busy ? '⏳ מעביר...' : '✓ העבר אירוע'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
