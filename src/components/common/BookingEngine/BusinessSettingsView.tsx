'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { uploadBlobToStorage } from '@/lib/firebase';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import {
  BUSINESS_CATEGORIES,
  type BookingBusinessProfile,
  type BusinessCategoryId,
} from '@/types/booking';
import { MAIN_APP_ORIGIN } from '@/constants/version';
import { normalizeSlug } from '@/utils/bookingSlots';
import SettingsServicesPanel from './SettingsServicesPanel';
import SettingsSchedulePanel from './SettingsSchedulePanel';
import SettingsHolidaysPanel from './SettingsHolidaysPanel';
import SettingsStaffPanel from './SettingsStaffPanel';

interface BusinessSettingsViewProps {
  profile: BookingBusinessProfile;
  onSaveProfile: (updated: BookingBusinessProfile, previousSlug: string) => Promise<boolean>;
}

type SettingsSectionId = 'menu' | 'share' | 'services' | 'staff' | 'schedule' | 'holidays' | 'details';

/**
 * Genuine Apple iOS Settings GUI:
 * Clean 5-row overview menu (zero clutter, zero scrolling wall!) where each tap opens a focused panel.
 */
const CUSTOM_PROFESSIONS_KEY = 'smartshare_custom_professions_v1';

export default function BusinessSettingsView({ profile, onSaveProfile }: BusinessSettingsViewProps) {
  const [draft, setDraft] = useState<BookingBusinessProfile>(profile);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('menu');
  const [saving, setSaving] = useState(false);
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedCustomProfessions, setSavedCustomProfessions] = useState<string[]>([]);
  const [customProfInput, setCustomProfInput] = useState<string>(profile.customCategoryLabel || '');
  const [showCustomProfBox, setShowCustomProfBox] = useState<boolean>(
    profile.category === 'other' && Boolean(profile.customCategoryLabel)
  );

  // Hardware Back (Android Galaxy & iOS swipe-back) returns from sub-section to Settings Menu (never jumps to /home!)
  useHardwareBack(activeSection !== 'menu', () => setActiveSection('menu'), 'booking_settings_section');

  // Load saved custom professions from localStorage for future reuse
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_PROFESSIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSavedCustomProfessions(parsed.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 30));
        }
      }
    } catch {}
  }, []);

  // Apple-Style Instant Auto-Save (650ms debounce — ZERO manual save button required!)
  const lastSavedJsonRef = useRef<string>(JSON.stringify(profile));
  const lastSavedSlugRef = useRef<string>(profile.slug);
  const onSaveRef = useRef(onSaveProfile);
  onSaveRef.current = onSaveProfile;

  useEffect(() => {
    const draftJson = JSON.stringify(draft);
    if (draftJson === lastSavedJsonRef.current) return;

    setAutoSaveState('saving');
    const timer = setTimeout(async () => {
      setSaving(true);
      setError(null);
      try {
        const clean: BookingBusinessProfile = {
          ...draft,
          slug: normalizeSlug(draft.slug || lastSavedSlugRef.current),
        };
        const ok = await onSaveRef.current(clean, lastSavedSlugRef.current);
        if (ok) {
          lastSavedJsonRef.current = JSON.stringify(clean);
          lastSavedSlugRef.current = clean.slug;
          setAutoSaveState('saved');
          setTimeout(() => setAutoSaveState((prev) => (prev === 'saved' ? 'idle' : prev)), 2200);
        }
      } catch (err: any) {
        setError(err?.message || 'שגיאה בשמירה אוטומטית');
        setAutoSaveState('idle');
      } finally {
        setSaving(false);
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [draft]);

  const handleSaveCustomProfession = () => {
    const label = customProfInput.trim().slice(0, 50);
    if (!label) return;
    const nextList = Array.from(new Set([label, ...savedCustomProfessions])).slice(0, 30);
    setSavedCustomProfessions(nextList);
    try {
      localStorage.setItem(CUSTOM_PROFESSIONS_KEY, JSON.stringify(nextList));
    } catch {}
    setDraft((prev) => ({ ...prev, category: 'other', customCategoryLabel: label }));
    setToast(`✅ המקצוע "${label}" נשמר לרשימה ולפרופיל העסק`);
    setTimeout(() => setToast(null), 2400);
  };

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

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingLogo(true);
    setError(null);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `spaces/${draft.spaceId}/booking/logo_${Date.now()}.${ext}`;
      const url = await uploadBlobToStorage(file, path);
      setDraft((prev) => ({ ...prev, logoUrl: url }));
      setToast('✅ הלוגו הועלה ונשמר אוטומטית!');
      setTimeout(() => setToast(null), 2400);
    } catch (err: any) {
      setError(err?.message || 'שגיאה בהעלאת הלוגו');
    } finally {
      setUploadingLogo(false);
    }
  };

  const enabledDaysCount = Object.values(draft.workingHours || {}).filter((d) => d?.enabled).length;
  const totalBreaksCount = Object.values(draft.workingHours || {}).reduce(
    (sum, d) => sum + (Array.isArray(d?.breaks) ? d.breaks.length : 0),
    0
  );
  const customHolidayCount = Object.keys(draft.holidayRules || {}).length;

  const menuRows: Array<{
    id: SettingsSectionId;
    icon: string;
    iconBg: string;
    title: string;
    subtitle: string;
  }> = [
    {
      id: 'share',
      icon: '🔗',
      iconBg: '#dbeafe',
      title: 'קישור העסק והטמעה באתר',
      subtitle: `/b/${draft.slug} • קישור וואטסאפ + iframe`,
    },
    {
      id: 'services',
      icon: '✂️',
      iconBg: '#fce7f3',
      title: 'שירותים, משך ומחירים',
      subtitle: `${draft.services.length} שירותים פעילים`,
    },
    {
      id: 'staff',
      icon: '👥',
      iconBg: '#ede9fe',
      title: 'צוות, עובדים ומחליפים',
      subtitle:
        (draft.staffMembers || []).filter((m) => m.active).length > 0
          ? `${(draft.staffMembers || []).filter((m) => m.active).length} נותני שירות פעילים`
          : 'עסק של אדם אחד (אופציונלי)',
    },
    {
      id: 'schedule',
      icon: '🕒',
      iconBg: '#e0f2fe',
      title: 'שעות עבודה והפסקות',
      subtitle: `${enabledDaysCount} ימי עבודה${totalBreaksCount > 0 ? ` • ${totalBreaksCount} הפסקות` : ''}`,
    },
    {
      id: 'holidays',
      icon: '🇮🇱',
      iconBg: '#fef3c7',
      title: 'חגים, ערבי חג וחופשות',
      subtitle: `${customHolidayCount > 0 ? `${customHolidayCount} חגים מותאמים אישית` : draft.holidayMode === 'open_all' ? 'פתוח רגיל בחגים' : 'סגור בחגי שבתון'} • ${(draft.specialDates || []).length} חופשות`,
    },
    {
      id: 'details',
      icon: '🏢',
      iconBg: '#dcfce7',
      title: 'פרטי העסק, Waze ומדיניות',
      subtitle: draft.address ? `${draft.businessName} • ${draft.address}` : `${draft.businessName} • כתובת, ביטול ומקדמה`,
    },
  ];

  const sectionTitleMap: Record<SettingsSectionId, string> = {
    menu: 'הגדרות העסק',
    share: '🔗 קישור והטמעה באתר',
    services: '✂️ שירותים ומחירים',
    staff: '👥 צוות ונותני שירות',
    schedule: '🕒 שעות עבודה והפסקות',
    holidays: '🇮🇱 חגים וחופשות',
    details: '🏢 פרטי העסק ומדיניות',
  };

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Sub-page Back Bar (Apple iOS Navigation Style) */}
      {activeSection !== 'menu' && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: '#ffffff',
            borderRadius: '14px',
            padding: '0.6rem 0.85rem',
            border: '1px solid #e2e8f0',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveSection('menu')}
            style={{
              border: 'none',
              background: '#f1f5f9',
              color: '#0f172a',
              borderRadius: '10px',
              padding: '0.4rem 0.75rem',
              fontWeight: 800,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            → חזרה להגדרות
          </button>
          <span style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>
            {sectionTitleMap[activeSection]}
          </span>
        </div>
      )}

      {/* MAIN MENU (Clean iOS Grouped List) */}
      {activeSection === 'menu' && (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '20px',
            border: '1px solid #e2e8f0',
            overflow: 'hidden',
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)',
          }}
        >
          {menuRows.map((row, idx) => (
            <button
              key={row.id}
              type="button"
              onClick={() => setActiveSection(row.id)}
              style={{
                width: '100%',
                textAlign: 'right',
                background: '#ffffff',
                border: 'none',
                borderBottom: idx < menuRows.length - 1 ? '1px solid #f1f5f9' : 'none',
                padding: '0.95rem 1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.8rem',
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  background: row.iconBg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.2rem',
                  flexShrink: 0,
                }}
              >
                {row.icon}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: '0.94rem', color: '#0f172a' }}>{row.title}</div>
                <div
                  style={{
                    fontSize: '0.77rem',
                    color: '#64748b',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    marginTop: '0.12rem',
                  }}
                >
                  {row.subtitle}
                </div>
              </div>
              <span style={{ color: '#94a3b8', fontSize: '1.15rem', fontWeight: 700 }}>‹</span>
            </button>
          ))}
        </div>
      )}

      {/* SECTION 1: Share & Embed */}
      {activeSection === 'share' && (
        <div style={cardStyle}>
          <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
            שתף ללקוחות בוואטסאפ/אינסטגרם, או הטמע באתר שלך (Wix / WordPress / Shopify):
          </div>
          <div
            dir="ltr"
            style={{
              background: '#f1f5f9',
              padding: '0.65rem 0.8rem',
              borderRadius: '12px',
              fontSize: '0.82rem',
              color: '#0f172a',
              wordBreak: 'break-all',
              fontFamily: 'monospace',
            }}
          >
            {publicUrl}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
            <button type="button" onClick={() => copyText(publicUrl, 'link')} style={primaryBtn}>
              {copiedKey === 'link' ? '✓ הועתק!' : '📋 העתק קישור'}
            </button>
            <a
              href={publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ ...secondaryBtn, textDecoration: 'none', textAlign: 'center' }}
            >
              👁️ צפה בדף הלקוח
            </a>
            <button type="button" onClick={() => copyText(iframeSnippet, 'iframe')} style={secondaryBtn}>
              {copiedKey === 'iframe' ? '✓ הועתק!' : '🧩 קוד יומן (iframe)'}
            </button>
            <button type="button" onClick={() => copyText(buttonSnippet, 'btn')} style={secondaryBtn}>
              {copiedKey === 'btn' ? '✓ הועתק!' : '🔘 קוד כפתור לאתר'}
            </button>
          </div>
          <label style={labelStyle}>כתובת קצרה מותאמת (באנגלית בלבד)</label>
          <input
            type="text"
            value={draft.slug}
            onChange={(e) => setDraft({ ...draft, slug: normalizeSlug(e.target.value) })}
            placeholder="dani-barber"
            dir="ltr"
            style={{ ...inputStyle, textAlign: 'left' }}
          />
        </div>
      )}

      {/* SECTION 2: Services */}
      {activeSection === 'services' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <SettingsServicesPanel
            services={draft.services}
            onChange={(next) => setDraft({ ...draft, services: next })}
          />
          <div style={cardStyle}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                cursor: 'pointer',
              }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>
                  👁️ הצג מחירי ברירת מחדל בדף ההזמנה הציבורי
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem', lineHeight: 1.4 }}>
                  כבוי = המחיר מוסתר מאורחים (לקוח עם מחיר אישי שנקבע ב־👥 לקוחות עדיין יראה רק את המחיר האישי שלו).
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.showPricesPublicly !== false}
                onChange={(e) => setDraft({ ...draft, showPricesPublicly: e.target.checked })}
                style={{ width: '20px', height: '20px', accentColor: '#2563eb', flexShrink: 0 }}
              />
            </label>
          </div>
        </div>
      )}

      {/* SECTION 2B: Multi-Staff & Substitute Providers */}
      {activeSection === 'staff' && (
        <SettingsStaffPanel
          draft={draft}
          onChangeDraft={(updater) => setDraft((prev) => updater(prev))}
        />
      )}

      {/* SECTION 3: Weekly Schedule & Breaks */}
      {activeSection === 'schedule' && (
        <SettingsSchedulePanel
          workingHours={draft.workingHours}
          bufferMinutes={draft.bufferMinutes || 0}
          gapPolicy={draft.gapPolicy || 'smart_gap_free'}
          onChangeHours={(next) => setDraft({ ...draft, workingHours: next })}
          onChangeBuffer={(mins) => setDraft({ ...draft, bufferMinutes: mins })}
          onChangeGapPolicy={(policy) => setDraft({ ...draft, gapPolicy: policy })}
        />
      )}

      {/* SECTION 4: Israeli Holidays & Vacations */}
      {activeSection === 'holidays' && (
        <SettingsHolidaysPanel
          holidayMode={draft.holidayMode || 'close_major'}
          holidayRules={draft.holidayRules || {}}
          holidayEveHours={draft.holidayEveHours || { start: '09:00', end: '13:30' }}
          specialDates={draft.specialDates || []}
          onChangeHolidayMode={(mode) => setDraft({ ...draft, holidayMode: mode })}
          onChangeHolidayRules={(rules) => setDraft({ ...draft, holidayRules: rules })}
          onChangeHolidayEveHours={(hours) => setDraft({ ...draft, holidayEveHours: hours })}
          onChangeSpecialDates={(dates) => setDraft({ ...draft, specialDates: dates })}
        />
      )}

      {/* SECTION 5: Business Details, Waze & Policies */}
      {activeSection === 'details' && (
        <div style={cardStyle}>
          {/* Business Logo / Provider Portrait (Native Binary Blob — zero Base64!) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', paddingBottom: '0.4rem', borderBottom: '1px solid #f1f5f9' }}>
            <div
              style={{
                width: '58px',
                height: '58px',
                borderRadius: '16px',
                background: '#0f172a',
                color: '#ffffff',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.5rem',
                flexShrink: 0,
                border: '1px solid #cbd5e1',
              }}
            >
              {draft.logoUrl ? (
                <img
                  src={draft.logoUrl}
                  alt={draft.businessName}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                BUSINESS_CATEGORIES.find((c) => c.id === draft.category)?.icon || '✨'
              )}
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>לוגו העסק / תמונת פרופיל</div>
              <div style={{ fontSize: '0.73rem', color: '#64748b' }}>
                מוצג קבוע בראש דף קביעת התורים כדי שלקוחות יזהו אותך מיד.
              </div>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  style={{ display: 'none' }}
                />
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => logoInputRef.current?.click()}
                  style={{
                    padding: '0.38rem 0.72rem',
                    borderRadius: '9px',
                    border: '1px solid #bfdbfe',
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    fontWeight: 700,
                    fontSize: '0.76rem',
                    cursor: uploadingLogo ? 'wait' : 'pointer',
                  }}
                >
                  {uploadingLogo ? 'מעלה...' : draft.logoUrl ? '📷 החלף לוגו' : '📷 העלה לוגו / תמונה'}
                </button>
                {draft.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, logoUrl: '' }))}
                    style={{
                      padding: '0.38rem 0.65rem',
                      borderRadius: '9px',
                      border: '1px solid #fecaca',
                      background: '#fef2f2',
                      color: '#dc2626',
                      fontWeight: 700,
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                    }}
                  >
                    הסר
                  </button>
                )}
              </div>
            </div>
          </div>

          <label style={labelStyle}>שם העסק</label>
          <input
            type="text"
            value={draft.businessName}
            onChange={(e) => setDraft({ ...draft, businessName: e.target.value })}
            style={inputStyle}
          />

          <label style={labelStyle}>תחום העסק / מקצוע</label>
          <select
            value={
              draft.category === 'other' && draft.customCategoryLabel
                ? `custom:${draft.customCategoryLabel}`
                : draft.category
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__add_custom__') {
                setShowCustomProfBox(true);
                setDraft({ ...draft, category: 'other' });
              } else if (val.startsWith('custom:')) {
                const customLabel = val.slice(7);
                setCustomProfInput(customLabel);
                setShowCustomProfBox(true);
                setDraft({ ...draft, category: 'other', customCategoryLabel: customLabel });
              } else {
                setShowCustomProfBox(val === 'other');
                setDraft({
                  ...draft,
                  category: val as BusinessCategoryId,
                  customCategoryLabel: val === 'other' ? draft.customCategoryLabel : '',
                });
              }
            }}
            style={inputStyle}
          >
            {BUSINESS_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.label}
              </option>
            ))}
            {savedCustomProfessions.map((prof) => (
              <option key={`custom:${prof}`} value={`custom:${prof}`}>
                ✨ {prof} (שמור אישי)
              </option>
            ))}
            <option value="__add_custom__">➕ הוסף מקצוע חדש ידנית...</option>
          </select>

          {(showCustomProfBox || draft.category === 'other') && (
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '12px',
                padding: '0.65rem 0.75rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#334155' }}>
                ✏️ שם המקצוע / התחום שלך (יישמר אוטומטית להמשך):
              </label>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <input
                  type="text"
                  value={customProfInput}
                  onChange={(e) => {
                    const v = e.target.value;
                    setCustomProfInput(v);
                    setDraft((prev) => ({ ...prev, category: 'other', customCategoryLabel: v.trim() }));
                  }}
                  placeholder="למשל: מתקין מזגנים, מורה לגיטרה, מאמנת הורים..."
                  style={{ ...inputStyle, flex: 1 }}
                />
                <button
                  type="button"
                  onClick={handleSaveCustomProfession}
                  disabled={!customProfInput.trim()}
                  style={{
                    padding: '0.55rem 0.85rem',
                    borderRadius: '11px',
                    border: 'none',
                    background: customProfInput.trim() ? '#2563eb' : '#cbd5e1',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    cursor: customProfInput.trim() ? 'pointer' : 'not-allowed',
                    whiteSpace: 'nowrap',
                  }}
                >
                  + שמור לרשימה
                </button>
              </div>
            </div>
          )}

          <label style={labelStyle}>תיאור קצר לדף הנחיתה</label>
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

          <label style={labelStyle}>טלפון / וואטסאפ העסק</label>
          <input
            type="tel"
            value={draft.whatsapp}
            onChange={(e) => setDraft({ ...draft, whatsapp: e.target.value, phone: e.target.value })}
            placeholder="050-0000000"
            dir="ltr"
            style={{ ...inputStyle, textAlign: 'right' }}
          />

          <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '0.6rem', marginTop: '0.3rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.84rem', fontWeight: 700 }}>
              <input
                type="checkbox"
                checked={draft.requireApproval}
                onChange={(e) => setDraft({ ...draft, requireApproval: e.target.checked })}
                style={{ width: '16px', height: '16px', accentColor: '#2563eb' }}
              />
              דרוש אישור ידני שלי לפני שהתור מאושר
            </label>
          </div>

          <label style={labelStyle}>מדיניות ביטול (מוצגת ללקוח לפני אישור)</label>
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
            placeholder="למשל: מקדמה של 50 ₪ בביט לשריון התור"
            style={inputStyle}
          />
        </div>
      )}

      {error && <div style={{ color: '#dc2626', fontWeight: 700, fontSize: '0.84rem' }}>{error}</div>}
      {toast && (
        <div
          style={{
            background: '#dcfce7',
            color: '#15803d',
            padding: '0.68rem 0.9rem',
            borderRadius: '14px',
            fontWeight: 700,
            fontSize: '0.86rem',
            textAlign: 'center',
          }}
        >
          {toast}
        </div>
      )}

      {/* Apple Live Auto-Save Status Pill (Zero Manual Save Button!) */}
      {(saving || autoSaveState !== 'idle') && (
        <div
          style={{
            alignSelf: 'center',
            padding: '0.4rem 0.9rem',
            borderRadius: '999px',
            background: autoSaveState === 'saved' ? '#dcfce7' : '#eff6ff',
            color: autoSaveState === 'saved' ? '#15803d' : '#1d4ed8',
            fontWeight: 800,
            fontSize: '0.78rem',
            border: autoSaveState === 'saved' ? '1px solid #bbf7d0' : '1px solid #bfdbfe',
          }}
        >
          {saving || autoSaveState === 'saving' ? '⏳ שומר שינויים אוטומטית...' : '✓ כל השינויים נשמרו אוטומטית'}
        </div>
      )}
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
};

const labelStyle: React.CSSProperties = {
  fontSize: '0.76rem',
  fontWeight: 700,
  color: '#475569',
  marginTop: '0.15rem',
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

const primaryBtn: React.CSSProperties = {
  padding: '0.55rem 0.8rem',
  borderRadius: '11px',
  border: 'none',
  background: '#0f172a',
  color: '#ffffff',
  fontWeight: 700,
  fontSize: '0.8rem',
  cursor: 'pointer',
};

const secondaryBtn: React.CSSProperties = {
  padding: '0.55rem 0.8rem',
  borderRadius: '11px',
  border: '1px solid #cbd5e1',
  background: '#f8fafc',
  color: '#0f172a',
  fontWeight: 700,
  fontSize: '0.8rem',
  cursor: 'pointer',
};
