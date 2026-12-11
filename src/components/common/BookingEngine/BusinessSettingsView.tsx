'use client';

import React, { useState } from 'react';
import {
  BUSINESS_CATEGORIES,
  type BookingBusinessProfile,
  type BookingService,
  type BookingSpecialDate,
  type BusinessCategoryId,
  type DayTimeRange,
} from '@/types/booking';
import { MAIN_APP_ORIGIN } from '@/constants/version';
import {
  formatHebrewDate,
  getDayLabelShort,
  normalizeSlug,
  TIME_PICKER_OPTIONS,
  toLocalIsoDate,
} from '@/utils/bookingSlots';

interface BusinessSettingsViewProps {
  profile: BookingBusinessProfile;
  onSaveProfile: (updated: BookingBusinessProfile, previousSlug: string) => Promise<boolean>;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

export default function BusinessSettingsView({ profile, onSaveProfile }: BusinessSettingsViewProps) {
  const [draft, setDraft] = useState<BookingBusinessProfile>(profile);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Inline service editing
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [showAddService, setShowAddService] = useState(false);
  const [newSrvName, setNewSrvName] = useState('');
  const [newSrvDuration, setNewSrvDuration] = useState(45);
  const [newSrvPrice, setNewSrvPrice] = useState('150');

  // Special date / vacation / holiday override form
  const [showAddSpecial, setShowAddSpecial] = useState(false);
  const [spDate, setSpDate] = useState(toLocalIsoDate(new Date()));
  const [spEndDate, setSpEndDate] = useState('');
  const [spLabel, setSpLabel] = useState('');
  const [spClosed, setSpClosed] = useState(true);
  const [spStart, setSpStart] = useState('09:00');
  const [spEnd, setSpEnd] = useState('14:00');

  const publicUrl = `${MAIN_APP_ORIGIN}/b/${draft.slug}`;
  const iframeSnippet = `<iframe src="${publicUrl}?embed=1" style="width:100%;min-height:680px;border:0;border-radius:16px;" loading="lazy"></iframe>`;
  const buttonSnippet = `<a href="${publicUrl}" target="_blank" rel="noopener" style="display:inline-block;padding:12px 22px;background:#0f172a;color:#fff;border-radius:999px;font-weight:700;text-decoration:none;font-family:sans-serif;">📅 קבע תור עכשיו</a>`;

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleUpdateService = (id: string, patch: Partial<BookingService>) => {
    setDraft((prev) => ({
      ...prev,
      services: prev.services.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddService = () => {
    if (!newSrvName.trim()) return;
    const item: BookingService = {
      id: `srv_${Date.now().toString(36)}`,
      name: newSrvName.trim(),
      durationMinutes: Math.max(10, Number(newSrvDuration) || 30),
      price: Math.max(0, parseInt(newSrvPrice, 10) || 0),
      active: true,
    };
    setDraft((prev) => ({ ...prev, services: [...prev.services, item] }));
    setNewSrvName('');
    setShowAddService(false);
  };

  const handleRemoveService = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      services: prev.services.filter((s) => s.id !== id),
    }));
    if (editingServiceId === id) setEditingServiceId(null);
  };

  const getDayShifts = (dayKey: string): DayTimeRange[] => {
    const day = draft.workingHours[dayKey];
    if (!day) return [{ start: '09:00', end: '18:00' }];
    if (Array.isArray(day.shifts) && day.shifts.length > 0) return day.shifts;
    return [{ start: day.start || '09:00', end: day.end || '18:00' }];
  };

  const updateDayShifts = (dayKey: string, nextShifts: DayTimeRange[]) => {
    const prevDay = draft.workingHours[dayKey] || { enabled: true, start: '09:00', end: '18:00' };
    setDraft({
      ...draft,
      workingHours: {
        ...draft.workingHours,
        [dayKey]: {
          ...prevDay,
          start: nextShifts[0]?.start || prevDay.start,
          end: nextShifts[0]?.end || prevDay.end,
          shifts: nextShifts,
        },
      },
    });
  };

  const handleCopySundayToWeekdays = () => {
    const sun = draft.workingHours['0'];
    if (!sun) return;
    const sunShifts = getDayShifts('0').map((s) => ({ ...s }));
    const next = { ...draft.workingHours };
    for (const k of ['1', '2', '3', '4']) {
      next[k] = {
        enabled: sun.enabled,
        start: sunShifts[0].start,
        end: sunShifts[0].end,
        shifts: sunShifts.map((s) => ({ ...s })),
      };
    }
    setDraft({ ...draft, workingHours: next });
    setToast('✓ שעות יום א׳ הועתקו לימים ב׳–ה׳');
    setTimeout(() => setToast(null), 2200);
  };

  const handleAddSpecialDate = () => {
    if (!spDate) return;
    const item: BookingSpecialDate = {
      id: `sp_${Date.now().toString(36)}`,
      date: spDate,
      ...(spEndDate && spEndDate > spDate ? { endDate: spEndDate } : {}),
      label: spLabel.trim() || (spClosed ? 'יום חופש / חסום' : 'שעות מיוחדות'),
      closed: spClosed,
      ...(!spClosed ? { start: spStart, end: spEnd } : {}),
    };
    setDraft((prev) => ({
      ...prev,
      specialDates: [...(prev.specialDates || []), item].sort((a, b) => a.date.localeCompare(b.date)),
    }));
    setSpLabel('');
    setSpEndDate('');
    setShowAddSpecial(false);
  };

  const handleRemoveSpecialDate = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      specialDates: (prev.specialDates || []).filter((s) => s.id !== id),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setToast(null);
    try {
      const clean: BookingBusinessProfile = {
        ...draft,
        slug: normalizeSlug(draft.slug || profile.slug),
      };
      const ok = await onSaveProfile(clean, profile.slug);
      if (ok) {
        setDraft(clean);
        setEditingServiceId(null);
        setToast('✅ הגדרות העסק נשמרו ועודכנו בלייב!');
        setTimeout(() => setToast(null), 3000);
      }
    } catch (err: any) {
      setError(err?.message || 'שגיאה בשמירה');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      {/* 1. Public Link & Website Embed Card */}
      <section style={cardStyle}>
        <div style={sectionTitleStyle}>🔗 קישור העסק והטמעה באתר חיצוני</div>
        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
          שתף ללקוחות בוואטסאפ/אינסטגרם, או הטמע באתר שלך (Wix / WordPress / Shopify):
        </div>
        <div
          dir="ltr"
          style={{
            background: '#f1f5f9',
            padding: '0.6rem 0.75rem',
            borderRadius: '12px',
            fontSize: '0.8rem',
            color: '#0f172a',
            wordBreak: 'break-all',
            fontFamily: 'monospace',
          }}
        >
          {publicUrl}
        </div>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => copyText(publicUrl, 'link')} style={primarySmallBtn}>
            {copiedKey === 'link' ? '✓ הועתק!' : '📋 העתק קישור'}
          </button>
          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ ...secondarySmallBtn, textDecoration: 'none' }}
          >
            👁️ צפה בדף הלקוח
          </a>
          <button type="button" onClick={() => copyText(iframeSnippet, 'iframe')} style={secondarySmallBtn}>
            {copiedKey === 'iframe' ? '✓ הועתק!' : '🧩 הטמעת יומן (iframe)'}
          </button>
          <button type="button" onClick={() => copyText(buttonSnippet, 'btn')} style={secondarySmallBtn}>
            {copiedKey === 'btn' ? '✓ הועתק!' : '🔘 כפתור לאתר'}
          </button>
        </div>
      </section>

      {/* 2. Services & Pricing (Full Inline Edit + Apple Duration Chips) */}
      <section style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={sectionTitleStyle}>✂️ שירותים, משך ומחיר</div>
          <button
            type="button"
            onClick={() => setShowAddService((v) => !v)}
            style={showAddService ? secondarySmallBtn : primarySmallBtn}
          >
            {showAddService ? 'סגור' : '+ שירות חדש'}
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {draft.services.map((srv) => {
            const isEditing = editingServiceId === srv.id;
            return (
              <div
                key={srv.id}
                style={{
                  padding: '0.7rem 0.8rem',
                  borderRadius: '14px',
                  background: isEditing ? '#eff6ff' : '#f8fafc',
                  border: isEditing ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                {!isEditing ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>{srv.name}</div>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        ⏱️ {srv.durationMinutes} דק׳ • 💳 ₪{srv.price}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={() => setEditingServiceId(srv.id)}
                        style={{
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#0f172a',
                          borderRadius: '9px',
                          padding: '0.35rem 0.65rem',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        ✏️ ערוך
                      </button>
                      {draft.services.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveService(srv.id)}
                          style={{
                            border: 'none',
                            background: '#fee2e2',
                            color: '#dc2626',
                            borderRadius: '9px',
                            padding: '0.35rem 0.55rem',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          הסר
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <label style={labelStyle}>שם השירות</label>
                    <input
                      type="text"
                      value={srv.name}
                      onChange={(e) => handleUpdateService(srv.id, { name: e.target.value })}
                      style={inputStyle}
                    />
                    <label style={labelStyle}>משך השירות (דקות)</label>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {DURATION_PRESETS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => handleUpdateService(srv.id, { durationMinutes: mins })}
                          style={{
                            padding: '0.35rem 0.65rem',
                            borderRadius: '999px',
                            border: srv.durationMinutes === mins ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                            background: srv.durationMinutes === mins ? '#2563eb' : '#ffffff',
                            color: srv.durationMinutes === mins ? '#ffffff' : '#334155',
                            fontWeight: 700,
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                          }}
                        >
                          {mins} דק׳
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end' }}>
                      <div style={{ flex: 1 }}>
                        <label style={labelStyle}>מחיר (₪)</label>
                        <input
                          type="number"
                          min={0}
                          value={srv.price}
                          onChange={(e) =>
                            handleUpdateService(srv.id, { price: Math.max(0, parseInt(e.target.value, 10) || 0) })
                          }
                          style={inputStyle}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingServiceId(null)}
                        style={{ ...primarySmallBtn, padding: '0.68rem 1rem' }}
                      >
                        ✓ סיים עריכה
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Clean Add New Service Drawer */}
        {showAddService && (
          <div
            style={{
              background: '#f8fafc',
              borderRadius: '14px',
              padding: '0.85rem',
              border: '1px solid #cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <input
              type="text"
              value={newSrvName}
              onChange={(e) => setNewSrvName(e.target.value)}
              placeholder="שם השירות החדש (למשל: אימון זוגי)"
              style={inputStyle}
            />
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {DURATION_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setNewSrvDuration(mins)}
                  style={{
                    padding: '0.32rem 0.6rem',
                    borderRadius: '999px',
                    border: newSrvDuration === mins ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                    background: newSrvDuration === mins ? '#2563eb' : '#ffffff',
                    color: newSrvDuration === mins ? '#ffffff' : '#334155',
                    fontWeight: 700,
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                  }}
                >
                  {mins} דק׳
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                type="number"
                min={0}
                value={newSrvPrice}
                onChange={(e) => setNewSrvPrice(e.target.value)}
                placeholder="מחיר ₪"
                style={{ ...inputStyle, flex: 1 }}
              />
              <button type="button" onClick={handleAddService} style={{ ...primarySmallBtn, padding: '0 1.1rem' }}>
                + הוסף שירות
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. Working Hours (ZERO Mobile Overflow + Split Shifts / Breaks + 1-Tap Copy!) */}
      <section style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
          <div style={sectionTitleStyle}>🕒 ימי עבודה, שעות והפסקות</div>
          <button type="button" onClick={handleCopySundayToWeekdays} style={secondarySmallBtn}>
            📋 העתק יום א׳ ל-ב׳–ה׳
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {['0', '1', '2', '3', '4', '5', '6'].map((dayKey) => {
            const day = draft.workingHours[dayKey] || { enabled: false, start: '09:00', end: '18:00' };
            const shifts = getDayShifts(dayKey);
            return (
              <div
                key={dayKey}
                style={{
                  background: day.enabled ? '#f8fafc' : '#f1f5f9',
                  borderRadius: '13px',
                  padding: '0.6rem 0.7rem',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 800, fontSize: '0.88rem', color: day.enabled ? '#0f172a' : '#94a3b8' }}>
                    <input
                      type="checkbox"
                      checked={day.enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          workingHours: {
                            ...draft.workingHours,
                            [dayKey]: { ...day, enabled: e.target.checked },
                          },
                        })
                      }
                      style={{ width: '16px', height: '16px', accentColor: '#2563eb' }}
                    />
                    יום {getDayLabelShort(Number(dayKey))}
                  </label>

                  {day.enabled ? (
                    shifts.length < 2 ? (
                      <button
                        type="button"
                        onClick={() =>
                          updateDayShifts(dayKey, [
                            { start: shifts[0].start, end: '13:00' },
                            { start: '15:00', end: '20:00' },
                          ])
                        }
                        style={{
                          border: 'none',
                          background: '#e0f2fe',
                          color: '#0369a1',
                          borderRadius: '8px',
                          padding: '0.24rem 0.55rem',
                          fontSize: '0.73rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        + פיצול / הפסקה
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => updateDayShifts(dayKey, [shifts[0]])}
                        style={{
                          border: 'none',
                          background: '#fee2e2',
                          color: '#dc2626',
                          borderRadius: '8px',
                          padding: '0.24rem 0.55rem',
                          fontSize: '0.73rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        אחד משמרות
                      </button>
                    )
                  ) : (
                    <span style={{ color: '#94a3b8', fontSize: '0.78rem', fontWeight: 600 }}>סגור</span>
                  )}
                </div>

                {day.enabled &&
                  shifts.map((shift, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr auto 1fr',
                        alignItems: 'center',
                        gap: '0.4rem',
                        width: '100%',
                      }}
                    >
                      <select
                        value={shift.start}
                        onChange={(e) => {
                          const next = shifts.map((s, i) => (i === idx ? { ...s, start: e.target.value } : s));
                          updateDayShifts(dayKey, next);
                        }}
                        style={compactTimeSelectStyle}
                      >
                        {TIME_PICKER_OPTIONS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700 }}>עד</span>
                      <select
                        value={shift.end}
                        onChange={(e) => {
                          const next = shifts.map((s, i) => (i === idx ? { ...s, end: e.target.value } : s));
                          updateDayShifts(dayKey, next);
                        }}
                        style={compactTimeSelectStyle}
                      >
                        {TIME_PICKER_OPTIONS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.3rem', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>מרווח התארגנות בין תורים:</span>
          <select
            value={draft.bufferMinutes || 0}
            onChange={(e) => setDraft({ ...draft, bufferMinutes: Number(e.target.value) })}
            style={{ padding: '0.42rem 0.65rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.84rem', background: '#fff' }}
          >
            <option value={0}>ללא מרווח</option>
            <option value={5}>5 דקות</option>
            <option value={10}>10 דקות</option>
            <option value={15}>15 דקות</option>
            <option value={30}>30 דקות</option>
          </select>
        </div>
      </section>

      {/* 4. Israeli Holidays & Special Dates / Vacations */}
      <section style={cardStyle}>
        <div style={sectionTitleStyle}>🇮🇱 חגי ישראל, חופשות ותאריכים מיוחדים</div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
          <button
            type="button"
            onClick={() => setDraft({ ...draft, holidayMode: 'close_major' })}
            style={{
              padding: '0.65rem 0.55rem',
              borderRadius: '12px',
              border: (draft.holidayMode || 'close_major') === 'close_major' ? '2px solid #2563eb' : '1px solid #cbd5e1',
              background: (draft.holidayMode || 'close_major') === 'close_major' ? '#eff6ff' : '#f8fafc',
              color: '#0f172a',
              fontWeight: 700,
              fontSize: '0.78rem',
              cursor: 'pointer',
              lineHeight: 1.35,
            }}
          >
            🇮🇱 סגור אוטומטית בחגים
            <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500 }}>+ ערב חג מקוצר (עד 13:30)</div>
          </button>
          <button
            type="button"
            onClick={() => setDraft({ ...draft, holidayMode: 'open_all' })}
            style={{
              padding: '0.65rem 0.55rem',
              borderRadius: '12px',
              border: draft.holidayMode === 'open_all' ? '2px solid #2563eb' : '1px solid #cbd5e1',
              background: draft.holidayMode === 'open_all' ? '#eff6ff' : '#f8fafc',
              color: '#0f172a',
              fontWeight: 700,
              fontSize: '0.78rem',
              cursor: 'pointer',
              lineHeight: 1.35,
            }}
          >
            🗓️ פתוח גם בחגים
            <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500 }}>לפי שעות השבוע הרגילות</div>
          </button>
        </div>

        {/* Special Dates / Vacations List */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.3rem' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155' }}>
            חופשות / ימים חסומים / שעות חריגות ({(draft.specialDates || []).length})
          </span>
          <button
            type="button"
            onClick={() => setShowAddSpecial((v) => !v)}
            style={showAddSpecial ? secondarySmallBtn : primarySmallBtn}
          >
            {showAddSpecial ? 'סגור' : '+ תאריך / חופשה'}
          </button>
        </div>

        {showAddSpecial && (
          <div
            style={{
              background: '#f8fafc',
              borderRadius: '14px',
              padding: '0.8rem',
              border: '1px solid #cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <input
              type="text"
              value={spLabel}
              onChange={(e) => setSpLabel(e.target.value)}
              placeholder="סיבה (למשל: חופשה באילת / חול המועד / כנס)"
              style={inputStyle}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
              <div>
                <label style={labelStyle}>מתאריך</label>
                <input
                  type="date"
                  value={spDate}
                  onChange={(e) => setSpDate(e.target.value)}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>עד תאריך (אופציונלי)</label>
                <input
                  type="date"
                  value={spEndDate}
                  min={spDate}
                  onChange={(e) => setSpEndDate(e.target.value)}
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.45rem' }}>
              <button
                type="button"
                onClick={() => setSpClosed(true)}
                style={{
                  flex: 1,
                  padding: '0.48rem',
                  borderRadius: '10px',
                  border: spClosed ? '2px solid #dc2626' : '1px solid #cbd5e1',
                  background: spClosed ? '#fef2f2' : '#ffffff',
                  color: spClosed ? '#dc2626' : '#334155',
                  fontWeight: 700,
                  fontSize: '0.8rem',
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
                  padding: '0.48rem',
                  borderRadius: '10px',
                  border: !spClosed ? '2px solid #2563eb' : '1px solid #cbd5e1',
                  background: !spClosed ? '#eff6ff' : '#ffffff',
                  color: !spClosed ? '#1d4ed8' : '#334155',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                🕒 שעות מיוחדות
              </button>
            </div>

            {!spClosed && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '0.4rem' }}>
                <select value={spStart} onChange={(e) => setSpStart(e.target.value)} style={compactTimeSelectStyle}>
                  {TIME_PICKER_OPTIONS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b' }}>עד</span>
                <select value={spEnd} onChange={(e) => setSpEnd(e.target.value)} style={compactTimeSelectStyle}>
                  {TIME_PICKER_OPTIONS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            )}

            <button type="button" onClick={handleAddSpecialDate} style={primarySmallBtn}>
              + הוסף לרשימת החריגים
            </button>
          </div>
        )}

        {(draft.specialDates || []).length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {(draft.specialDates || []).map((sd) => (
              <div
                key={sd.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.55rem 0.75rem',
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
                  <div style={{ fontSize: '0.76rem', color: '#475569' }}>
                    {formatHebrewDate(sd.date)}
                    {sd.endDate ? ` – ${formatHebrewDate(sd.endDate)}` : ''}
                    {!sd.closed ? ` • ${sd.start}–${sd.end}` : ' • סגור'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveSpecialDate(sd.id)}
                  style={{
                    border: 'none',
                    background: '#ffffff',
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
        )}
      </section>

      {/* 5. Business Profile Details */}
      <section style={cardStyle}>
        <div style={sectionTitleStyle}>🏢 פרטי העסק וניווט Waze</div>
        <label style={labelStyle}>שם העסק</label>
        <input
          type="text"
          value={draft.businessName}
          onChange={(e) => setDraft({ ...draft, businessName: e.target.value })}
          style={inputStyle}
        />

        <label style={labelStyle}>קטגוריה</label>
        <select
          value={draft.category}
          onChange={(e) => setDraft({ ...draft, category: e.target.value as BusinessCategoryId })}
          style={inputStyle}
        >
          {BUSINESS_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.label}
            </option>
          ))}
        </select>

        <label style={labelStyle}>משפט פתיחה קצר לדף הנחיתה</label>
        <input
          type="text"
          value={draft.tagline}
          onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
          style={inputStyle}
        />

        <label style={labelStyle}>כתובת העסק (לניווט Waze בקליק אחד)</label>
        <input
          type="text"
          value={draft.address}
          onChange={(e) => setDraft({ ...draft, address: e.target.value })}
          placeholder="למשל: הרצל 45, חדרה"
          style={inputStyle}
        />

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          <div>
            <label style={labelStyle}>טלפון / וואטסאפ העסק</label>
            <input
              type="tel"
              value={draft.whatsapp}
              onChange={(e) => setDraft({ ...draft, whatsapp: e.target.value, phone: e.target.value })}
              placeholder="050-0000000"
              dir="ltr"
              style={{ ...inputStyle, textAlign: 'right' }}
            />
          </div>
          <div>
            <label style={labelStyle}>כתובת מקוצרת (באנגלית)</label>
            <input
              type="text"
              value={draft.slug}
              onChange={(e) => setDraft({ ...draft, slug: normalizeSlug(e.target.value) })}
              placeholder="dani-barber"
              dir="ltr"
              style={{ ...inputStyle, textAlign: 'left' }}
            />
          </div>
        </div>
      </section>

      {/* 6. Rules: Approval, Cancellation & Deposit */}
      <section style={cardStyle}>
        <div style={sectionTitleStyle}>🛡️ אישורים, מדיניות ביטול ומקדמה</div>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={draft.requireApproval}
            onChange={(e) => setDraft({ ...draft, requireApproval: e.target.checked })}
            style={{ width: '16px', height: '16px', accentColor: '#2563eb' }}
          />
          דרוש אישור ידני שלי לפני שהתור מאושר (כבוי = אישור אוטומטי)
        </label>

        <label style={labelStyle}>מדיניות ביטול (תוצג ללקוח לפני אישור)</label>
        <input
          type="text"
          value={draft.cancellationPolicy}
          onChange={(e) => setDraft({ ...draft, cancellationPolicy: e.target.value })}
          style={inputStyle}
        />

        <label style={labelStyle}>הערת מקדמה / תשלום מראש (אופציונלי)</label>
        <input
          type="text"
          value={draft.depositNote}
          onChange={(e) => setDraft({ ...draft, depositNote: e.target.value })}
          placeholder="למשל: נדרשת מקדמה של 50 ₪ בביט לשריון התור"
          style={inputStyle}
        />
      </section>

      {error && <div style={{ color: '#dc2626', fontWeight: 700, fontSize: '0.86rem' }}>{error}</div>}
      {toast && (
        <div
          style={{
            background: '#dcfce7',
            color: '#15803d',
            padding: '0.7rem 1rem',
            borderRadius: '14px',
            fontWeight: 700,
            fontSize: '0.88rem',
            textAlign: 'center',
          }}
        >
          {toast}
        </div>
      )}

      <button
        type="button"
        disabled={saving}
        onClick={handleSave}
        style={{
          width: '100%',
          padding: '0.95rem',
          borderRadius: '16px',
          border: 'none',
          background: '#2563eb',
          color: '#ffffff',
          fontWeight: 800,
          fontSize: '1rem',
          cursor: saving ? 'wait' : 'pointer',
          boxShadow: '0 6px 18px rgba(37, 99, 235, 0.28)',
        }}
      >
        {saving ? 'שומר הגדרות...' : '💾 שמור הגדרות עסק'}
      </button>
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: '#ffffff',
  borderRadius: '18px',
  padding: '1rem',
  border: '1px solid #e2e8f0',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.55rem',
  overflow: 'hidden',
};

const sectionTitleStyle: React.CSSProperties = {
  fontWeight: 800,
  fontSize: '0.95rem',
  color: '#0f172a',
};

const labelStyle: React.CSSProperties = {
  fontSize: '0.78rem',
  fontWeight: 700,
  color: '#475569',
  marginTop: '0.1rem',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.65rem 0.8rem',
  borderRadius: '12px',
  border: '1px solid #cbd5e1',
  fontSize: '0.88rem',
  boxSizing: 'border-box',
  background: '#ffffff',
};

const compactTimeSelectStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.48rem 0.5rem',
  borderRadius: '10px',
  border: '1px solid #cbd5e1',
  background: '#ffffff',
  fontSize: '0.86rem',
  fontWeight: 700,
  color: '#0f172a',
  textAlign: 'center',
  boxSizing: 'border-box',
};

const primarySmallBtn: React.CSSProperties = {
  padding: '0.46rem 0.85rem',
  borderRadius: '10px',
  border: 'none',
  background: '#0f172a',
  color: '#ffffff',
  fontWeight: 700,
  fontSize: '0.79rem',
  cursor: 'pointer',
};

const secondarySmallBtn: React.CSSProperties = {
  padding: '0.46rem 0.78rem',
  borderRadius: '10px',
  border: '1px solid #cbd5e1',
  background: '#ffffff',
  color: '#0f172a',
  fontWeight: 700,
  fontSize: '0.79rem',
  cursor: 'pointer',
};
