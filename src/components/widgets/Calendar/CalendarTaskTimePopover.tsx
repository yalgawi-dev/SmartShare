'use client';

import React, { useState } from 'react';
import { HebrewTimeSelect } from './HebrewTimeSelect';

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
  onConfirm: (next: TaskTimeScheduleValue) => void | Promise<void>;
  onCancel: () => void;
}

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
  const day = dt.getDay(); // 0=Sun .. 4=Thu
  const diff = day <= 4 ? 4 - day : 4 + (7 - day);
  dt.setDate(dt.getDate() + (diff === 0 ? 7 : diff));
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatShortHebDate(ymd?: string): string {
  if (!ymd || !ymd.includes('-')) return '';
  const [, m, d] = ymd.split('-');
  return `${d}/${m}`;
}

/**
 * Single Source of Truth — Apple Reminders × Calendar Unified Time, Range & Deadline Picker.
 * Reused identically on Task Cards (1-tap edit) AND Quick-Add Bottom Bar (Rule 2, 4, 6, 13).
 * Completely independent of Task Assignee ("מתי / עד מתי" is separate from "מי אחראי").
 */
export const CalendarTaskTimePopover: React.FC<CalendarTaskTimePopoverProps> = ({
  baseDate,
  value,
  initialTab,
  confirmLabel = '✓ שמור',
  onConfirm,
  onCancel,
}) => {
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

  const handleClearAll = async () => {
    setTime('');
    setEndTime('');
    setDueDate('');
    setDueTime('');
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm({
        time: undefined,
        endTime: undefined,
        dueDate: undefined,
        dueTime: undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const applyDuration = (minutes: number) => {
    const start = time || '12:00';
    if (!time) setTime(start);
    setEndTime(addMinutesToHHMM(start, minutes));
  };

  return (
    <div
      dir="rtl"
      onClick={(e) => e.stopPropagation()}
      style={{
        background: '#ffffff',
        border: '1px solid #cbd5e1',
        borderRadius: '16px',
        padding: '0.65rem 0.75rem',
        boxShadow: '0 8px 24px rgba(15, 23, 42, 0.1)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.55rem',
      }}
    >
      {/* Apple iOS Segmented Control: Time & Window vs Deadline */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          background: '#E5E5EA',
          padding: '2.5px',
          borderRadius: '10px',
          gap: '2px',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('time')}
          style={{
            border: 'none',
            background: activeTab === 'time' ? '#ffffff' : 'transparent',
            color: activeTab === 'time' ? '#1c1c1e' : '#64748b',
            borderRadius: '8px',
            padding: '0.32rem 0.45rem',
            fontSize: '0.74rem',
            fontWeight: activeTab === 'time' ? 900 : 700,
            cursor: 'pointer',
            boxShadow: activeTab === 'time' ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
          }}
        >
          <span>🕒</span>
          <span>שעה וטווח</span>
          {time && (
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '999px',
                background: '#4f46e5',
              }}
            />
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('deadline')}
          style={{
            border: 'none',
            background: activeTab === 'deadline' ? '#ffffff' : 'transparent',
            color: activeTab === 'deadline' ? '#1c1c1e' : '#64748b',
            borderRadius: '8px',
            padding: '0.32rem 0.45rem',
            fontSize: '0.74rem',
            fontWeight: activeTab === 'deadline' ? 900 : 700,
            cursor: 'pointer',
            boxShadow: activeTab === 'deadline' ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
          }}
        >
          <span>⏳</span>
          <span>יעד לביצוע</span>
          {dueDate && (
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '999px',
                background: '#d97706',
              }}
            />
          )}
        </button>
      </div>

      {/* Live Summary Strip */}
      {hasAny && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.35rem',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '0.28rem 0.5rem',
            fontSize: '0.7rem',
            fontWeight: 800,
            color: '#334155',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            {time && (
              <span style={{ color: '#4338ca' }}>
                🕒 <span dir="ltr">{time}{endTime ? `–${endTime}` : ''}</span>
              </span>
            )}
            {dueDate && (
              <span style={{ color: '#b45309' }}>
                ⏳ עד {formatShortHebDate(dueDate)}{dueTime ? ` ${dueTime}` : ''}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setTime('');
              setEndTime('');
              setDueDate('');
              setDueTime('');
            }}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#dc2626',
              fontSize: '0.68rem',
              fontWeight: 800,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            נקה
          </button>
        </div>
      )}

      {/* TAB 1: START TIME & OPTIONAL END TIME (WINDOW) */}
      {activeTab === 'time' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569' }}>
              שעת התחלה (אופציונלי):
            </span>
            {time && (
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
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                הסר שעה
              </button>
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
            quickPresets={['08:00', '09:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00']}
            compact
          />

          {/* Quick Duration / End-Time Row */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', marginTop: '2px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b' }}>
                ⏱️ טווח / שעת סיום (אופציונלי):
              </span>
              {endTime && (
                <button
                  type="button"
                  onClick={() => setEndTime('')}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#64748b',
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  ללא סיום
                </button>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
              {[
                { label: '+30 דק׳', min: 30 },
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
                      padding: '0.24rem 0.52rem',
                      borderRadius: '999px',
                      border: active ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                      background: active ? '#eef2ff' : '#f8fafc',
                      color: active ? '#4338ca' : '#334155',
                      fontSize: '0.69rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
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
                  padding: '0.2rem 0.42rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#0f172a',
                  background: '#ffffff',
                }}
              />
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: DEADLINE ("עד מתי לבצע") */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569' }}>
              עד איזה תאריך לסיים את המשימה?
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
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                הסר יעד
              </button>
            )}
          </div>

          {/* 1-Tap Apple Deadline Presets */}
          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
            {[
              { label: 'היום', ymd: baseDate || todayYmd },
              { label: 'מחר', ymd: tomorrowYmd },
              { label: '+3 ימים', ymd: plus3Ymd },
              { label: 'סוף השבוע (ה׳)', ymd: endOfWeekYmd },
            ].map((p) => {
              const active = dueDate === p.ymd;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setDueDate(p.ymd)}
                  style={{
                    padding: '0.26rem 0.58rem',
                    borderRadius: '999px',
                    border: active ? '1.5px solid #d97706' : '1px solid #cbd5e1',
                    background: active ? '#fef3c7' : '#f8fafc',
                    color: active ? '#92400e' : '#334155',
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Custom Date & Optional Deadline Hour */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.66rem', fontWeight: 800, color: '#64748b' }}>
              <span>תאריך יעד:</span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                style={{
                  padding: '0.32rem 0.45rem',
                  borderRadius: '9px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  color: '#0f172a',
                  background: '#ffffff',
                }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.66rem', fontWeight: 800, color: '#64748b' }}>
              <span>עד שעה (אופציונלי):</span>
              <input
                type="time"
                value={dueTime}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val && !dueDate) setDueDate(baseDate || todayYmd);
                  setDueTime(val);
                }}
                style={{
                  padding: '0.32rem 0.45rem',
                  borderRadius: '9px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  color: '#0f172a',
                  background: '#ffffff',
                }}
              />
            </label>
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem', paddingTop: '2px' }}>
        {(value.time || value.endTime || value.dueDate) ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleClearAll()}
            style={{
              padding: '0.3rem 0.58rem',
              borderRadius: '9px',
              border: '1px solid #fecaca',
              background: '#fef2f2',
              color: '#dc2626',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            הסר הכל
          </button>
        ) : (
          <span />
        )}
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            style={{
              padding: '0.3rem 0.62rem',
              borderRadius: '9px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#475569',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ביטול
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave()}
            style={{
              padding: '0.32rem 0.8rem',
              borderRadius: '9px',
              border: 'none',
              background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
              color: '#ffffff',
              fontSize: '0.74rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            {busy ? 'שומר...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
