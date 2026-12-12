'use client';

import React, { useState } from 'react';
import type { BookingGapPolicy, DayTimeRange, WeeklyWorkingHours } from '@/types/booking';
import { getDayLabelShort, TIME_PICKER_OPTIONS } from '@/utils/bookingSlots';

interface SettingsSchedulePanelProps {
  workingHours: WeeklyWorkingHours;
  bufferMinutes: number;
  gapPolicy?: BookingGapPolicy;
  onChangeHours: (next: WeeklyWorkingHours) => void;
  onChangeBuffer: (minutes: number) => void;
  onChangeGapPolicy?: (policy: BookingGapPolicy) => void;
}

/**
 * Apple-clean Weekly Schedule & Unlimited Breaks Manager.
 * Mental model: Normal working hours (09:00–18:00) + Unlimited Breaks (`☕ 13:00–14:00`, `16:00–16:30`, etc.)
 * Includes 1-Tap "Apply Daily Lunch Break" AND 1-Tap Copy with Instant Undo (`↩️ בטל`).
 */
export default function SettingsSchedulePanel({
  workingHours,
  bufferMinutes,
  gapPolicy = 'smart_gap_free',
  onChangeHours,
  onChangeBuffer,
  onChangeGapPolicy,
}: SettingsSchedulePanelProps) {
  const [undoSnapshot, setUndoSnapshot] = useState<WeeklyWorkingHours | null>(null);
  const [undoLabel, setUndoLabel] = useState<string>('');

  // Quick recurring break bar (apply to all active days in 1 tap!)
  const [showQuickBreak, setShowQuickBreak] = useState(false);
  const [quickBreakStart, setQuickBreakStart] = useState('13:00');
  const [quickBreakEnd, setQuickBreakEnd] = useState('14:00');

  const cloneHours = (h: WeeklyWorkingHours): WeeklyWorkingHours =>
    JSON.parse(JSON.stringify(h));

  const applyWithUndo = (next: WeeklyWorkingHours, label: string) => {
    setUndoSnapshot(cloneHours(workingHours));
    setUndoLabel(label);
    onChangeHours(next);
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    onChangeHours(undoSnapshot);
    setUndoSnapshot(null);
    setUndoLabel('');
  };

  const handleCopySundayToWeekdays = () => {
    const sun = workingHours['0'];
    if (!sun) return;
    const next = cloneHours(workingHours);
    for (const k of ['1', '2', '3', '4']) {
      next[k] = {
        enabled: sun.enabled,
        start: sun.start,
        end: sun.end,
        breaks: (sun.breaks || []).map((b) => ({ ...b })),
      };
    }
    applyWithUndo(next, 'שעות יום א׳ הועתקו לימים ב׳–ה׳');
  };

  const handleApplyBreakToAllActiveDays = () => {
    if (quickBreakEnd <= quickBreakStart) return;
    const next = cloneHours(workingHours);
    for (const k of ['0', '1', '2', '3', '4', '5', '6']) {
      if (!next[k]?.enabled) continue;
      const existing = Array.isArray(next[k].breaks) ? next[k].breaks! : [];
      const dup = existing.some((b) => b.start === quickBreakStart && b.end === quickBreakEnd);
      if (!dup) {
        next[k].breaks = [...existing, { start: quickBreakStart, end: quickBreakEnd }];
      }
    }
    applyWithUndo(next, `הפסקה ${quickBreakStart}–${quickBreakEnd} נוספה לכל ימי העבודה`);
    setShowQuickBreak(false);
  };

  const addBreakToDay = (dayKey: string) => {
    const next = cloneHours(workingHours);
    const day = next[dayKey];
    if (!day) return;
    const existing = Array.isArray(day.breaks) ? day.breaks : [];
    const defaultNew: DayTimeRange =
      existing.length === 0 ? { start: '13:00', end: '14:00' } : { start: '16:30', end: '17:00' };
    day.breaks = [...existing, defaultNew];
    // Clear legacy shifts if user switches to clean breaks model
    delete day.shifts;
    onChangeHours(next);
  };

  const updateBreakOnDay = (dayKey: string, idx: number, patch: Partial<DayTimeRange>) => {
    const next = cloneHours(workingHours);
    const breaks = next[dayKey]?.breaks || [];
    next[dayKey].breaks = breaks.map((b, i) => (i === idx ? { ...b, ...patch } : b));
    onChangeHours(next);
  };

  const removeBreakOnDay = (dayKey: string, idx: number) => {
    const next = cloneHours(workingHours);
    const breaks = next[dayKey]?.breaks || [];
    next[dayKey].breaks = breaks.filter((_, i) => i !== idx);
    onChangeHours(next);
  };

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {/* Apple Quick Action Chips */}
      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
        <button type="button" onClick={handleCopySundayToWeekdays} style={chipBtn}>
          📋 העתק יום א׳ ל-ב׳–ה׳
        </button>
        <button
          type="button"
          onClick={() => setShowQuickBreak((v) => !v)}
          style={{
            ...chipBtn,
            background: showQuickBreak ? '#0f172a' : '#eff6ff',
            color: showQuickBreak ? '#ffffff' : '#1d4ed8',
            borderColor: '#bfdbfe',
          }}
        >
          ☕ הפסקה קבועה לכל השבוע
        </button>
      </div>

      {/* Instant Undo Banner */}
      {undoSnapshot && (
        <div
          style={{
            background: '#0f172a',
            color: '#ffffff',
            borderRadius: '12px',
            padding: '0.6rem 0.85rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.8rem',
            gap: '0.5rem',
          }}
        >
          <span>✓ {undoLabel}</span>
          <button
            type="button"
            onClick={handleUndo}
            style={{
              border: '1px solid rgba(255,255,255,0.35)',
              background: 'rgba(255,255,255,0.14)',
              color: '#ffffff',
              borderRadius: '8px',
              padding: '0.28rem 0.65rem',
              fontWeight: 800,
              fontSize: '0.78rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            ↩️ בטל
          </button>
        </div>
      )}

      {/* Quick Recurring Break Bar */}
      {showQuickBreak && (
        <div
          style={{
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: '14px',
            padding: '0.8rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.84rem', color: '#1e3a8a' }}>
            ☕ הוסף הפסקה קבועה (למשל ארוחת צהריים) לכל ימי העבודה הפעילים:
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '0.4rem' }}>
            <select value={quickBreakStart} onChange={(e) => setQuickBreakStart(e.target.value)} style={timeSelect}>
              {TIME_PICKER_OPTIONS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>עד</span>
            <select value={quickBreakEnd} onChange={(e) => setQuickBreakEnd(e.target.value)} style={timeSelect}>
              {TIME_PICKER_OPTIONS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleApplyBreakToAllActiveDays}
            style={{
              padding: '0.55rem',
              borderRadius: '10px',
              border: 'none',
              background: '#2563eb',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            החל הפסקה על כל ימי העבודה
          </button>
        </div>
      )}

      {/* Days List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        {['0', '1', '2', '3', '4', '5', '6'].map((dayKey) => {
          const day = workingHours[dayKey] || { enabled: false, start: '09:00', end: '18:00', breaks: [] };
          const breaks = Array.isArray(day.breaks) ? day.breaks : [];
          return (
            <div
              key={dayKey}
              style={{
                background: day.enabled ? '#ffffff' : '#f1f5f9',
                borderRadius: '15px',
                padding: '0.7rem 0.8rem',
                border: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    fontWeight: 800,
                    fontSize: '0.9rem',
                    color: day.enabled ? '#0f172a' : '#94a3b8',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={day.enabled}
                    onChange={(e) => {
                      const next = cloneHours(workingHours);
                      next[dayKey] = { ...day, enabled: e.target.checked };
                      onChangeHours(next);
                    }}
                    style={{ width: '17px', height: '17px', accentColor: '#2563eb' }}
                  />
                  יום {getDayLabelShort(Number(dayKey))}
                </label>

                {day.enabled ? (
                  <button
                    type="button"
                    onClick={() => addBreakToDay(dayKey)}
                    style={{
                      border: 'none',
                      background: '#fef3c7',
                      color: '#92400e',
                      borderRadius: '9px',
                      padding: '0.28rem 0.6rem',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    ☕ + הפסקה
                  </button>
                ) : (
                  <span style={{ color: '#94a3b8', fontSize: '0.78rem', fontWeight: 600 }}>סגור</span>
                )}
              </div>

              {day.enabled && (
                <>
                  {/* Main working hours row */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '0.4rem' }}>
                    <select
                      value={day.start}
                      onChange={(e) => {
                        const next = cloneHours(workingHours);
                        next[dayKey] = { ...day, start: e.target.value };
                        delete next[dayKey].shifts;
                        onChangeHours(next);
                      }}
                      style={timeSelect}
                    >
                      {TIME_PICKER_OPTIONS.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                    <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700 }}>עד</span>
                    <select
                      value={day.end}
                      onChange={(e) => {
                        const next = cloneHours(workingHours);
                        next[dayKey] = { ...day, end: e.target.value };
                        delete next[dayKey].shifts;
                        onChangeHours(next);
                      }}
                      style={timeSelect}
                    >
                      {TIME_PICKER_OPTIONS.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>

                  {/* Unlimited Breaks List for this day */}
                  {breaks.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingTop: '0.2rem' }}>
                      {breaks.map((br, idx) => (
                        <div
                          key={idx}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'auto 1fr auto 1fr auto',
                            alignItems: 'center',
                            gap: '0.35rem',
                            background: '#fffbeb',
                            border: '1px solid #fde68a',
                            borderRadius: '10px',
                            padding: '0.35rem 0.45rem',
                          }}
                        >
                          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#92400e' }}>☕</span>
                          <select
                            value={br.start}
                            onChange={(e) => updateBreakOnDay(dayKey, idx, { start: e.target.value })}
                            style={breakTimeSelect}
                          >
                            {TIME_PICKER_OPTIONS.map((t) => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                          <span style={{ fontSize: '0.72rem', color: '#92400e', fontWeight: 700 }}>–</span>
                          <select
                            value={br.end}
                            onChange={(e) => updateBreakOnDay(dayKey, idx, { end: e.target.value })}
                            style={breakTimeSelect}
                          >
                            {TIME_PICKER_OPTIONS.map((t) => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => removeBreakOnDay(dayKey, idx)}
                            title="הסר הפסקה"
                            style={{
                              border: 'none',
                              background: '#fee2e2',
                              color: '#dc2626',
                              borderRadius: '7px',
                              width: '26px',
                              height: '26px',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Smart Gap-Prevention Policy (Apple / Square / Fresha style) */}
      {onChangeGapPolicy && (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.85rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>
            🧲 מניעת חורים מתים ביומן (הזמנת לקוחות)
          </div>
          <div style={{ fontSize: '0.76rem', color: '#64748b', lineHeight: 1.4 }}>
            קובע אילו שעות פנויות יוצגו ללקוחות כדי למנוע רווחים מבוזבזים בין תור לתור:
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {[
              {
                id: 'smart_gap_free' as BookingGapPolicy,
                title: '🧲 מניעת חורים חכמה (מומלץ)',
                desc: 'חוסם אוטומטית שעות שמשאירות רווח מת שקצר מהשירות הקצר ביותר שלך.',
              },
              {
                id: 'tight_cluster' as BookingGapPolicy,
                title: '🧱 צמוד לתורים בלבד (טטריס)',
                desc: 'כשיש כבר תור ביום, מציע רק שעות שצמודות לתורים הקיימים — אפס חורים.',
              },
              {
                id: 'flexible' as BookingGapPolicy,
                title: '🔓 גמיש מלא',
                desc: 'מאפשר ללקוח לבחור כל שעה פנויה ללא הגבלת מרווחים.',
              },
            ].map((opt) => {
              const active = gapPolicy === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeGapPolicy(opt.id)}
                  style={{
                    width: '100%',
                    textAlign: 'right',
                    padding: '0.62rem 0.75rem',
                    borderRadius: '12px',
                    border: active ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                    background: active ? '#eff6ff' : '#f8fafc',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: '0.82rem', color: active ? '#1d4ed8' : '#0f172a' }}>
                    {opt.title}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '0.12rem' }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Buffer between appointments */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '14px',
          padding: '0.75rem 0.85rem',
          border: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
        }}
      >
        <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>מרווח התארגנות בין תורים:</span>
        <select
          value={bufferMinutes || 0}
          onChange={(e) => onChangeBuffer(Number(e.target.value))}
          style={{ padding: '0.42rem 0.65rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.84rem', background: '#fff' }}
        >
          <option value={0}>ללא מרווח</option>
          <option value={5}>5 דקות</option>
          <option value={10}>10 דקות</option>
          <option value={15}>15 דקות</option>
          <option value={30}>30 דקות</option>
        </select>
      </div>
    </div>
  );
}

const chipBtn: React.CSSProperties = {
  flex: 1,
  minWidth: '140px',
  padding: '0.52rem 0.7rem',
  borderRadius: '11px',
  border: '1px solid #cbd5e1',
  background: '#ffffff',
  color: '#0f172a',
  fontWeight: 700,
  fontSize: '0.78rem',
  cursor: 'pointer',
};

const timeSelect: React.CSSProperties = {
  width: '100%',
  padding: '0.48rem 0.45rem',
  borderRadius: '10px',
  border: '1px solid #cbd5e1',
  background: '#f8fafc',
  fontSize: '0.86rem',
  fontWeight: 700,
  color: '#0f172a',
  textAlign: 'center',
  boxSizing: 'border-box',
};

const breakTimeSelect: React.CSSProperties = {
  width: '100%',
  padding: '0.32rem 0.25rem',
  borderRadius: '8px',
  border: '1px solid #fcd34d',
  background: '#ffffff',
  fontSize: '0.8rem',
  fontWeight: 700,
  color: '#78350f',
  textAlign: 'center',
  boxSizing: 'border-box',
};
