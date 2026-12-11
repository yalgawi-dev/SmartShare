'use client';

import React, { useState } from 'react';
import type {
  BookingSpecialDate,
  DayTimeRange,
  HolidayMode,
  HolidayOverrideRule,
} from '@/types/booking';
import {
  formatHebrewDate,
  ISRAELI_HOLIDAY_CATALOG,
  TIME_PICKER_OPTIONS,
  toLocalIsoDate,
} from '@/utils/bookingSlots';

interface SettingsHolidaysPanelProps {
  holidayMode: HolidayMode;
  holidayRules: Record<string, HolidayOverrideRule>;
  holidayEveHours: DayTimeRange;
  specialDates: BookingSpecialDate[];
  onChangeHolidayMode: (mode: HolidayMode) => void;
  onChangeHolidayRules: (rules: Record<string, HolidayOverrideRule>) => void;
  onChangeHolidayEveHours: (hours: DayTimeRange) => void;
  onChangeSpecialDates: (dates: BookingSpecialDate[]) => void;
}

/**
 * Full Per-Holiday Granular Flexibility + Custom Holiday Eves + Vacations / Special Dates.
 * Every single Israeli holiday can be set independently to: Closed / Custom Hours / Regular Hours!
 */
export default function SettingsHolidaysPanel({
  holidayMode,
  holidayRules,
  holidayEveHours,
  specialDates,
  onChangeHolidayMode,
  onChangeHolidayRules,
  onChangeHolidayEveHours,
  onChangeSpecialDates,
}: SettingsHolidaysPanelProps) {
  const [showAllHolidays, setShowAllHolidays] = useState(true);
  const [showAddSpecial, setShowAddSpecial] = useState(false);
  const [spDate, setSpDate] = useState(toLocalIsoDate(new Date()));
  const [spEndDate, setSpEndDate] = useState('');
  const [spLabel, setSpLabel] = useState('');
  const [spClosed, setSpClosed] = useState(true);
  const [spStart, setSpStart] = useState('09:00');
  const [spEnd, setSpEnd] = useState('14:00');

  const getEffectiveRule = (holidayName: string): HolidayOverrideRule => {
    if (holidayRules[holidayName]) return holidayRules[holidayName];
    const meta = ISRAELI_HOLIDAY_CATALOG.find((h) => h.name === holidayName);
    if (holidayMode === 'open_all') {
      return { mode: 'regular' };
    }
    if (meta?.defaultMode === 'closed') return { mode: 'closed' };
    if (meta?.defaultMode === 'custom') {
      return {
        mode: 'custom',
        start: holidayEveHours.start || meta.defaultStart || '09:00',
        end: holidayEveHours.end || meta.defaultEnd || '13:30',
      };
    }
    return { mode: 'regular' };
  };

  const setRuleForHoliday = (holidayName: string, rule: HolidayOverrideRule) => {
    onChangeHolidayRules({
      ...holidayRules,
      [holidayName]: rule,
    });
  };

  const applyGlobalPreset = (preset: 'standard' | 'short_all' | 'open_all') => {
    if (preset === 'standard') {
      onChangeHolidayMode('close_major');
      onChangeHolidayRules({});
    } else if (preset === 'open_all') {
      onChangeHolidayMode('open_all');
      onChangeHolidayRules({});
    } else {
      // Short hours on all major holidays (09:00-14:00) — user can still customize any single holiday!
      onChangeHolidayMode('close_major');
      const next: Record<string, HolidayOverrideRule> = {};
      ISRAELI_HOLIDAY_CATALOG.forEach((h) => {
        if (h.defaultMode !== 'regular') {
          next[h.name] = { mode: 'custom', start: '09:00', end: '14:00' };
        }
      });
      onChangeHolidayRules(next);
    }
  };

  const handleAddSpecial = () => {
    if (!spDate) return;
    const item: BookingSpecialDate = {
      id: `sp_${Date.now().toString(36)}`,
      date: spDate,
      ...(spEndDate && spEndDate > spDate ? { endDate: spEndDate } : {}),
      label: spLabel.trim() || (spClosed ? 'חופשה / סגור' : 'שעות מיוחדות'),
      closed: spClosed,
      ...(!spClosed ? { start: spStart, end: spEnd } : {}),
    };
    onChangeSpecialDates([...specialDates, item].sort((a, b) => a.date.localeCompare(b.date)));
    setSpLabel('');
    setSpEndDate('');
    setShowAddSpecial(false);
  };

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* 1. Quick Global Presets */}
      <div style={cardBox}>
        <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>תבנית מהירה לחגי ישראל</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
          <button type="button" onClick={() => applyGlobalPreset('standard')} style={presetBtn}>
            🚫 סגור בחגים
            <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 500 }}>+ ערב חג מקוצר</div>
          </button>
          <button type="button" onClick={() => applyGlobalPreset('short_all')} style={presetBtn}>
            🕒 מתכונת חג
            <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 500 }}>09:00–14:00</div>
          </button>
          <button type="button" onClick={() => applyGlobalPreset('open_all')} style={presetBtn}>
            ✅ פתוח רגיל
            <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 500 }}>לפי ימי השבוע</div>
          </button>
        </div>

        {/* Configurable Holiday Eve default hours */}
        <div style={{ marginTop: '0.35rem', paddingTop: '0.55rem', borderTop: '1px solid #f1f5f9' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>
            🕯️ שעות ברירת מחדל בערבי חג:
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '0.4rem' }}>
            <select
              value={holidayEveHours.start}
              onChange={(e) => onChangeHolidayEveHours({ ...holidayEveHours, start: e.target.value })}
              style={timeSelect}
            >
              {TIME_PICKER_OPTIONS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b' }}>עד</span>
            <select
              value={holidayEveHours.end}
              onChange={(e) => onChangeHolidayEveHours({ ...holidayEveHours, end: e.target.value })}
              style={timeSelect}
            >
              {TIME_PICKER_OPTIONS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 2. Per-Holiday Granular Control (100% Flexibility!) */}
      <div style={cardBox}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>
            🇮🇱 שליטה פרטנית לכל חג ({ISRAELI_HOLIDAY_CATALOG.length})
          </div>
          <button
            type="button"
            onClick={() => setShowAllHolidays((v) => !v)}
            style={{
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              borderRadius: '8px',
              padding: '0.28rem 0.6rem',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {showAllHolidays ? 'כווץ' : 'הצג הכל'}
          </button>
        </div>

        {showAllHolidays && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {ISRAELI_HOLIDAY_CATALOG.map((h) => {
              const rule = getEffectiveRule(h.name);
              return (
                <div
                  key={h.name}
                  style={{
                    background: '#f8fafc',
                    borderRadius: '12px',
                    padding: '0.6rem 0.7rem',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>
                      {h.icon} {h.name}
                    </span>

                    <div style={{ display: 'inline-flex', background: '#e2e8f0', padding: '2px', borderRadius: '9px' }}>
                      {[
                        { id: 'closed' as const, label: 'סגור' },
                        { id: 'custom' as const, label: 'שעות מיוחדות' },
                        { id: 'regular' as const, label: 'רגיל' },
                      ].map((opt) => {
                        const active = rule.mode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setRuleForHoliday(h.name, {
                                mode: opt.id,
                                ...(opt.id === 'custom'
                                  ? { start: rule.start || '09:00', end: rule.end || '14:00' }
                                  : {}),
                              })
                            }
                            style={{
                              border: 'none',
                              borderRadius: '7px',
                              padding: '0.26rem 0.5rem',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              background: active ? '#ffffff' : 'transparent',
                              color: active
                                ? opt.id === 'closed'
                                  ? '#dc2626'
                                  : opt.id === 'custom'
                                  ? '#2563eb'
                                  : '#15803d'
                                : '#475569',
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {rule.mode === 'custom' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '0.4rem' }}>
                      <select
                        value={rule.start || '09:00'}
                        onChange={(e) => setRuleForHoliday(h.name, { ...rule, mode: 'custom', start: e.target.value })}
                        style={timeSelect}
                      >
                        {TIME_PICKER_OPTIONS.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>עד</span>
                      <select
                        value={rule.end || '14:00'}
                        onChange={(e) => setRuleForHoliday(h.name, { ...rule, mode: 'custom', end: e.target.value })}
                        style={timeSelect}
                      >
                        {TIME_PICKER_OPTIONS.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Vacations & Specific Dates */}
      <div style={cardBox}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>
            ✈️ חופשות ותאריכים חריגים ({specialDates.length})
          </div>
          <button
            type="button"
            onClick={() => setShowAddSpecial((v) => !v)}
            style={{
              padding: '0.4rem 0.75rem',
              borderRadius: '10px',
              border: 'none',
              background: showAddSpecial ? '#e2e8f0' : '#0f172a',
              color: showAddSpecial ? '#0f172a' : '#ffffff',
              fontWeight: 700,
              fontSize: '0.78rem',
              cursor: 'pointer',
            }}
          >
            {showAddSpecial ? 'סגור' : '+ תאריך / חופשה'}
          </button>
        </div>

        {showAddSpecial && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', background: '#f8fafc', padding: '0.75rem', borderRadius: '12px' }}>
            <input
              type="text"
              value={spLabel}
              onChange={(e) => setSpLabel(e.target.value)}
              placeholder="סיבה (חופשה / כנס / שעות חריגות)"
              style={inputStyle}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>מתאריך</div>
                <input type="date" value={spDate} onChange={(e) => setSpDate(e.target.value)} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>עד תאריך (אופציונלי)</div>
                <input type="date" value={spEndDate} min={spDate} onChange={(e) => setSpEndDate(e.target.value)} style={inputStyle} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.45rem' }}>
              <button
                type="button"
                onClick={() => setSpClosed(true)}
                style={{
                  flex: 1,
                  padding: '0.45rem',
                  borderRadius: '10px',
                  border: spClosed ? '2px solid #dc2626' : '1px solid #cbd5e1',
                  background: spClosed ? '#fef2f2' : '#fff',
                  color: spClosed ? '#dc2626' : '#334155',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                🚫 סגור כל היום
              </button>
              <button
                type="button"
                onClick={() => setSpClosed(false)}
                style={{
                  flex: 1,
                  padding: '0.45rem',
                  borderRadius: '10px',
                  border: !spClosed ? '2px solid #2563eb' : '1px solid #cbd5e1',
                  background: !spClosed ? '#eff6ff' : '#fff',
                  color: !spClosed ? '#1d4ed8' : '#334155',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                🕒 שעות מיוחדות
              </button>
            </div>
            {!spClosed && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '0.4rem' }}>
                <select value={spStart} onChange={(e) => setSpStart(e.target.value)} style={timeSelect}>
                  {TIME_PICKER_OPTIONS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <span style={{ fontSize: '0.76rem', fontWeight: 700 }}>עד</span>
                <select value={spEnd} onChange={(e) => setSpEnd(e.target.value)} style={timeSelect}>
                  {TIME_PICKER_OPTIONS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={handleAddSpecial}
              style={{
                padding: '0.55rem',
                borderRadius: '10px',
                border: 'none',
                background: '#2563eb',
                color: '#fff',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              + הוסף תאריך חריג
            </button>
          </div>
        )}

        {specialDates.map((sd) => (
          <div
            key={sd.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '0.55rem 0.7rem',
              borderRadius: '12px',
              background: sd.closed ? '#fef2f2' : '#eff6ff',
              border: sd.closed ? '1px solid #fecaca' : '1px solid #bfdbfe',
              fontSize: '0.82rem',
            }}
          >
            <div>
              <div style={{ fontWeight: 800, color: '#0f172a' }}>
                {sd.closed ? '🚫' : '🕒'} {sd.label}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#475569' }}>
                {formatHebrewDate(sd.date)}
                {sd.endDate ? ` – ${formatHebrewDate(sd.endDate)}` : ''}
                {!sd.closed ? ` • ${sd.start}–${sd.end}` : ' • סגור'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onChangeSpecialDates(specialDates.filter((x) => x.id !== sd.id))}
              style={{
                border: 'none',
                background: '#fff',
                color: '#dc2626',
                borderRadius: '8px',
                padding: '0.28rem 0.55rem',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              הסר
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

const cardBox: React.CSSProperties = {
  background: '#ffffff',
  borderRadius: '16px',
  padding: '0.9rem',
  border: '1px solid #e2e8f0',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.55rem',
};

const presetBtn: React.CSSProperties = {
  padding: '0.55rem 0.35rem',
  borderRadius: '11px',
  border: '1px solid #cbd5e1',
  background: '#f8fafc',
  color: '#0f172a',
  fontWeight: 700,
  fontSize: '0.76rem',
  cursor: 'pointer',
  lineHeight: 1.3,
};

const timeSelect: React.CSSProperties = {
  width: '100%',
  padding: '0.45rem 0.4rem',
  borderRadius: '10px',
  border: '1px solid #cbd5e1',
  background: '#ffffff',
  fontSize: '0.84rem',
  fontWeight: 700,
  color: '#0f172a',
  textAlign: 'center',
  boxSizing: 'border-box',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.58rem 0.7rem',
  borderRadius: '10px',
  border: '1px solid #cbd5e1',
  fontSize: '0.85rem',
  boxSizing: 'border-box',
  background: '#ffffff',
};
