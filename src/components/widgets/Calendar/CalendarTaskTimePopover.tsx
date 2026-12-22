'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { HebrewTimeSelect } from './HebrewTimeSelect';
import { useHardwareBack } from '@/hooks/useHardwareBack';

export interface TaskTimeScheduleValue {
  time?: string;
  endTime?: string;
  dueDate?: string;
  dueTime?: string;
}

interface CalendarTaskTimePopoverProps {
  /** Reference date (YYYY-MM-DD) of the day drawer or event */
  baseDate: string;
  value: TaskTimeScheduleValue;
  initialTab?: 'time' | 'deadline';
  confirmLabel?: string;
  /** Optional title of the task/event shown subtly in the sheet header */
  eventTitle?: string;
  onConfirm: (next: TaskTimeScheduleValue) => void | Promise<void>;
  onCancel: () => void;
}

const HEB_WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const HEB_MONTHS = [
  'בינואר',
  'בפברואר',
  'במרץ',
  'באפריל',
  'במאי',
  'ביוני',
  'ביולי',
  'באוגוסט',
  'בספטמבר',
  'באוקטובר',
  'בנובמבר',
  'בדצמבר',
];

function addMinutesToHHMM(hhmm: string, deltaMin: number): string {
  const [hStr, mStr] = (hhmm || '12:00').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return '13:00';
  const total = (h * 60 + m + deltaMin) % (24 * 60);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

function shiftYMDLocal(baseYmd: string, deltaDays: number): string {
  const parts = (baseYmd || '').split('-').map(Number);
  const dt =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getNextThursdayYMD(baseYmd: string): string {
  const parts = (baseYmd || '').split('-').map(Number);
  const dt =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  const day = dt.getDay();
  const diff = day <= 4 ? 4 - day : 4 + (7 - day);
  dt.setDate(dt.getDate() + (diff === 0 ? 7 : diff));
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatShortHebDate(ymd?: string): string {
  if (!ymd || !ymd.includes('-')) return '';
  const [, m, d] = ymd.split('-');
  return `${d}/${m}`;
}

function formatFullHebDate(ymd?: string): string {
  if (!ymd || !ymd.includes('-')) return '';
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return ymd;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return `יום ${HEB_WEEKDAYS[dt.getDay()]}, ${dt.getDate()} ${HEB_MONTHS[dt.getMonth()]}`;
}

/**
 * Single Source of Truth — Apple iOS Bottom Sheet for Task Time, Range & Deadline.
 * - Renders via Portal as a spacious full-width iOS Bottom Sheet (never cramped inside a card!).
 * - Zero duplicate clear buttons; zero empty native browser date/time dropdowns.
 * - Completely independent of Task Assignee ("מתי / עד מתי" vs "מי אחראי").
 */
export const CalendarTaskTimePopover: React.FC<CalendarTaskTimePopoverProps> = ({
  baseDate,
  value,
  initialTab,
  confirmLabel = '✓ שמור',
  eventTitle,
  onConfirm,
  onCancel,
}) => {
  useHardwareBack(true, onCancel, 'calendar_task_time_sheet');

  const [activeTab, setActiveTab] = useState<'time' | 'deadline'>(
    initialTab || (value.dueDate && !value.time ? 'deadline' : 'time')
  );
  const [time, setTime] = useState<string>(value.time || '');
  const [endTime, setEndTime] = useState<string>(value.endTime || '');
  const [dueDate, setDueDate] = useState<string>(value.dueDate || '');
  const [dueTime, setDueTime] = useState<string>(value.dueTime || '');
  const [busy, setBusy] = useState(false);

  const hasAny = Boolean(time || endTime || dueDate);
  const todayYmd = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const tomorrowYmd = shiftYMDLocal(todayYmd, 1);
  const plus3Ymd = shiftYMDLocal(todayYmd, 3);
  const endOfWeekYmd = getNextThursdayYMD(todayYmd);

  const handleSave = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm({
        time: time || undefined,
        endTime: time && endTime ? endTime : undefined,
        dueDate: dueDate || undefined,
        dueTime: dueDate && dueTime ? dueTime : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearAll = () => {
    setTime('');
    setEndTime('');
    setDueDate('');
    setDueTime('');
  };

  const applyDuration = (minutes: number) => {
    const start = time || '12:00';
    if (!time) setTime(start);
    setEndTime(addMinutesToHHMM(start, minutes));
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      dir="rtl"
      onClick={onCancel}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100080,
        background: 'rgba(15, 23, 42, 0.48)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '480px',
          maxHeight: '88dvh',
          overflowY: 'auto',
          background: '#F2F2F7',
          borderRadius: '24px 24px 0 0',
          padding: '0.55rem 1rem calc(1rem + env(safe-area-inset-bottom, 0px))',
          boxShadow: '0 -16px 48px rgba(15, 23, 42, 0.22)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        {/* iOS Drag Handle */}
        <div
          style={{
            width: '38px',
            height: '4.5px',
            borderRadius: '999px',
            background: '#cbd5e1',
            margin: '0 auto 2px',
          }}
        />

        {/* Sheet Header: Clean Title + Single Clear Button + Close */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '1.02rem', fontWeight: 900, color: '#1c1c1e' }}>
              🕒 זמן ויעד לביצוע
            </div>
            {eventTitle && (
              <div
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  color: '#64748b',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '250px',
                }}
              >
                {eventTitle}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
            {hasAny && (
              <button
                type="button"
                onClick={handleClearAll}
                style={{
                  border: 'none',
                  background: 'rgba(239, 68, 68, 0.1)',
                  color: '#dc2626',
                  borderRadius: '999px',
                  padding: '0.28rem 0.65rem',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                נקה הכל
              </button>
            )}
            <button
              type="button"
              onClick={onCancel}
              aria-label="סגור"
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '999px',
                border: 'none',
                background: '#E5E5EA',
                color: '#3c3c43',
                fontSize: '0.88rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Apple iOS Segmented Control */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            background: '#E5E5EA',
            padding: '3px',
            borderRadius: '12px',
            gap: '3px',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('time')}
            style={{
              border: 'none',
              background: activeTab === 'time' ? '#ffffff' : 'transparent',
              color: activeTab === 'time' ? '#1c1c1e' : '#64748b',
              borderRadius: '9px',
              padding: '0.46rem 0.5rem',
              fontSize: '0.82rem',
              fontWeight: activeTab === 'time' ? 900 : 700,
              cursor: 'pointer',
              boxShadow: activeTab === 'time' ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
            }}
          >
            <span>🕒</span>
            <span>שעה וטווח</span>
            {time && (
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 900,
                  color: '#4f46e5',
                  background: '#eef2ff',
                  padding: '1px 6px',
                  borderRadius: '999px',
                }}
                dir="ltr"
              >
                {time}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('deadline')}
            style={{
              border: 'none',
              background: activeTab === 'deadline' ? '#ffffff' : 'transparent',
              color: activeTab === 'deadline' ? '#1c1c1e' : '#64748b',
              borderRadius: '9px',
              padding: '0.46rem 0.5rem',
              fontSize: '0.82rem',
              fontWeight: activeTab === 'deadline' ? 900 : 700,
              cursor: 'pointer',
              boxShadow: activeTab === 'deadline' ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
            }}
          >
            <span>⏳</span>
            <span>יעד לביצוע</span>
            {dueDate && (
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 900,
                  color: '#b45309',
                  background: '#fef3c7',
                  padding: '1px 6px',
                  borderRadius: '999px',
                }}
              >
                {formatShortHebDate(dueDate)}
              </span>
            )}
          </button>
        </div>

        {/* ═══════════ TAB 1: TIME & RANGE ═══════════ */}
        {activeTab === 'time' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {/* Card A: Start Time */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                padding: '0.8rem 0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#1c1c1e' }}>
                  שעת התחלה
                </span>
                {time ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTime('');
                      setEndTime('');
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: '#ef4444',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    ללא שעה
                  </button>
                ) : (
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#8e8e93' }}>אופציונלי</span>
                )}
              </div>
              <HebrewTimeSelect
                value={time || '12:00'}
                onChange={(next) => {
                  setTime(next);
                  if (endTime && endTime <= next) {
                    setEndTime(addMinutesToHHMM(next, 60));
                  }
                }}
                quickPresets={['08:00', '09:00', '10:00', '12:00', '14:00', '16:00', '18:00', '19:00', '20:00']}
              />
            </div>

            {/* Card B: Duration / End Time */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                padding: '0.8rem 0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#1c1c1e' }}>
                  ⏱️ משך / שעת סיום
                </span>
                {endTime ? (
                  <button
                    type="button"
                    onClick={() => setEndTime('')}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: '#64748b',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    הסר סיום
                  </button>
                ) : (
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#8e8e93' }}>אופציונלי</span>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.38rem' }}>
                {[
                  { label: '+30 דק׳', min: 30 },
                  { label: '+45 דק׳', min: 45 },
                  { label: '+1 שעה', min: 60 },
                  { label: '+2 שעות', min: 120 },
                ].map((preset) => {
                  const targetEnd = time ? addMinutesToHHMM(time, preset.min) : '';
                  const active = Boolean(time && endTime && endTime === targetEnd);
                  return (
                    <button
                      key={preset.min}
                      type="button"
                      onClick={() => applyDuration(preset.min)}
                      style={{
                        padding: '0.44rem 0.3rem',
                        borderRadius: '11px',
                        border: active ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                        background: active ? '#eef2ff' : '#f8fafc',
                        color: active ? '#4338ca' : '#334155',
                        fontSize: '0.74rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Clean Apple Row for Custom End Time (zero blank browser box!) */}
              <div
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: '#f8fafc',
                  border: endTime ? '1.5px solid #c7d2fe' : '1px solid #e2e8f0',
                  borderRadius: '12px',
                  padding: '0.52rem 0.75rem',
                }}
              >
                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#334155' }}>
                  עד שעה מדויקת
                </span>
                <span
                  dir="ltr"
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 900,
                    color: endTime ? '#4338ca' : '#94a3b8',
                  }}
                >
                  {endTime ? `${time || '12:00'}–${endTime}` : 'בחר שעה ▾'}
                </span>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val && !time) setTime('12:00');
                    setEndTime(val);
                  }}
                  aria-label="שעת סיום"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    opacity: 0,
                    width: '100%',
                    height: '100%',
                    cursor: 'pointer',
                  }}
                />
              </div>
            </div>
          </div>
        ) : (
          /* ═══════════ TAB 2: DEADLINE ("יעד לביצוע") ═══════════ */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {/* Card A: 2x2 Apple Quick Deadline Presets */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                padding: '0.8rem 0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#1c1c1e' }}>
                  עד מתי לסיים?
                </span>
                {dueDate && (
                  <button
                    type="button"
                    onClick={() => {
                      setDueDate('');
                      setDueTime('');
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: '#ef4444',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    הסר יעד
                  </button>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                {[
                  { label: 'היום', icon: '📌', ymd: baseDate || todayYmd },
                  { label: 'מחר', icon: '☀️', ymd: tomorrowYmd },
                  { label: 'בעוד 3 ימים', icon: '📆', ymd: plus3Ymd },
                  { label: 'סוף השבוע (ה׳)', icon: '🏁', ymd: endOfWeekYmd },
                ].map((p) => {
                  const active = dueDate === p.ymd;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setDueDate(p.ymd)}
                      style={{
                        padding: '0.55rem 0.65rem',
                        borderRadius: '13px',
                        border: active ? '1.5px solid #d97706' : '1px solid #e2e8f0',
                        background: active ? '#fffbeb' : '#f8fafc',
                        color: active ? '#92400e' : '#1e293b',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.35rem',
                      }}
                    >
                      <span style={{ fontSize: '0.78rem', fontWeight: 900 }}>
                        {p.icon} {p.label}
                      </span>
                      <span style={{ fontSize: '0.7rem', fontWeight: 800, color: active ? '#b45309' : '#64748b' }}>
                        {formatShortHebDate(p.ymd)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Card B: Clean Apple Grouped Rows for Custom Date & Optional Hour (NEVER blank dropdowns!) */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                overflow: 'hidden',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              }}
            >
              {/* Custom Date Row */}
              <div
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.72rem 0.85rem',
                  borderBottom: '1px solid #f1f5f9',
                }}
              >
                <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#1c1c1e' }}>
                  📅 תאריך יעד
                </span>
                <span
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 900,
                    color: dueDate ? '#b45309' : '#007AFF',
                  }}
                >
                  {dueDate ? formatFullHebDate(dueDate) : 'בחר תאריך ▾'}
                </span>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  aria-label="תאריך יעד"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    opacity: 0,
                    width: '100%',
                    height: '100%',
                    cursor: 'pointer',
                  }}
                />
              </div>

              {/* Optional Deadline Hour Row */}
              <div
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.72rem 0.85rem',
                }}
              >
                <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#1c1c1e' }}>
                  ⏰ עד שעה (אופציונלי)
                </span>
                <span
                  dir="ltr"
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 900,
                    color: dueTime ? '#b45309' : '#8e8e93',
                  }}
                >
                  {dueTime || 'כל היום ▾'}
                </span>
                <input
                  type="time"
                  value={dueTime}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val && !dueDate) setDueDate(baseDate || todayYmd);
                    setDueTime(val);
                  }}
                  aria-label="עד שעה"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    opacity: 0,
                    width: '100%',
                    height: '100%',
                    cursor: 'pointer',
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Single Bold Apple Primary Save Button */}
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSave()}
          style={{
            width: '100%',
            border: 'none',
            borderRadius: '14px',
            padding: '0.82rem',
            background: 'linear-gradient(135deg, #007AFF, #4f46e5)',
            color: '#ffffff',
            fontSize: '0.94rem',
            fontWeight: 900,
            cursor: 'pointer',
            boxShadow: '0 6px 18px rgba(79, 70, 229, 0.28)',
          }}
        >
          {busy ? 'שומר...' : confirmLabel}
        </button>
      </div>
    </div>,
    document.body
  );
};
