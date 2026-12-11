'use client';

import React, { useState } from 'react';
import {
  BUSINESS_CATEGORIES,
  type BookingBusinessProfile,
  type BookingService,
  type BusinessCategoryId,
} from '@/types/booking';
import { MAIN_APP_ORIGIN } from '@/constants/version';
import { getDayLabelShort, normalizeSlug } from '@/utils/bookingSlots';

interface BusinessSettingsViewProps {
  profile: BookingBusinessProfile;
  onSaveProfile: (updated: BookingBusinessProfile, previousSlug: string) => Promise<boolean>;
}

export default function BusinessSettingsView({ profile, onSaveProfile }: BusinessSettingsViewProps) {
  const [draft, setDraft] = useState<BookingBusinessProfile>(profile);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // New service inline state
  const [newSrvName, setNewSrvName] = useState('');
  const [newSrvDuration, setNewSrvDuration] = useState('45');
  const [newSrvPrice, setNewSrvPrice] = useState('150');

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

  const handleAddService = () => {
    if (!newSrvName.trim()) return;
    const item: BookingService = {
      id: `srv_${Date.now().toString(36)}`,
      name: newSrvName.trim(),
      durationMinutes: Math.max(10, parseInt(newSrvDuration, 10) || 30),
      price: Math.max(0, parseInt(newSrvPrice, 10) || 0),
      active: true,
    };
    setDraft((prev) => ({ ...prev, services: [...prev.services, item] }));
    setNewSrvName('');
  };

  const handleRemoveService = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      services: prev.services.filter((s) => s.id !== id),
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
          שתף את הקישור ללקוחות בוואטסאפ/אינסטגרם, או הדבק את קוד ההטמעה באתר שלך (Wix / WordPress / Shopify):
        </div>
        <div
          dir="ltr"
          style={{
            background: '#f1f5f9',
            padding: '0.6rem 0.75rem',
            borderRadius: '12px',
            fontSize: '0.82rem',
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
            {copiedKey === 'iframe' ? '✓ קוד יומן הועתק!' : '🧩 העתק קוד הטמעה (iframe)'}
          </button>
          <button type="button" onClick={() => copyText(buttonSnippet, 'btn')} style={secondarySmallBtn}>
            {copiedKey === 'btn' ? '✓ קוד כפתור הועתק!' : '🔘 העתק כפתור לאתר'}
          </button>
        </div>
      </section>

      {/* 2. Business Details */}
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
          placeholder="למשל: עיצוב שיער ואימונים אישיים באווירה ביתית"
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

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <div style={{ flex: 1 }}>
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
          <div style={{ flex: 1 }}>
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

      {/* 3. Services & Pricing */}
      <section style={cardStyle}>
        <div style={sectionTitleStyle}>✂️ שירותים, משך ומחיר</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {draft.services.map((srv) => (
            <div
              key={srv.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.6rem 0.75rem',
                borderRadius: '12px',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a' }}>{srv.name}</div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  {srv.durationMinutes} דק׳ • ₪{srv.price}
                </div>
              </div>
              {draft.services.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveService(srv.id)}
                  style={{
                    border: 'none',
                    background: '#fee2e2',
                    color: '#dc2626',
                    borderRadius: '8px',
                    padding: '0.3rem 0.55rem',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  הסר
                </button>
              )}
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.3rem' }}>
          <input
            type="text"
            value={newSrvName}
            onChange={(e) => setNewSrvName(e.target.value)}
            placeholder="שם שירות חדש..."
            style={{ ...inputStyle, flex: 2, minWidth: '120px' }}
          />
          <input
            type="number"
            value={newSrvDuration}
            onChange={(e) => setNewSrvDuration(e.target.value)}
            placeholder="דק׳"
            style={{ ...inputStyle, width: '68px' }}
          />
          <input
            type="number"
            value={newSrvPrice}
            onChange={(e) => setNewSrvPrice(e.target.value)}
            placeholder="₪"
            style={{ ...inputStyle, width: '74px' }}
          />
          <button type="button" onClick={handleAddService} style={primarySmallBtn}>
            + הוסף
          </button>
        </div>
      </section>

      {/* 4. Working Hours & Buffer */}
      <section style={cardStyle}>
        <div style={sectionTitleStyle}>🕒 ימים, שעות פעילות ומרווח בין תורים</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {['0', '1', '2', '3', '4', '5', '6'].map((dayKey) => {
            const day = draft.workingHours[dayKey] || { enabled: false, start: '09:00', end: '18:00' };
            return (
              <div
                key={dayKey}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  fontSize: '0.85rem',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: '64px', fontWeight: 700 }}>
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
                    style={{ accentColor: '#2563eb' }}
                  />
                  יום {getDayLabelShort(Number(dayKey))}
                </label>

                {day.enabled ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <input
                      type="time"
                      value={day.start}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          workingHours: { ...draft.workingHours, [dayKey]: { ...day, start: e.target.value } },
                        })
                      }
                      style={{ padding: '0.32rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                    />
                    <span>עד</span>
                    <input
                      type="time"
                      value={day.end}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          workingHours: { ...draft.workingHours, [dayKey]: { ...day, end: e.target.value } },
                        })
                      }
                      style={{ padding: '0.32rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                    />
                  </div>
                ) : (
                  <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>סגור</span>
                )}
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.4rem' }}>
          <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>מרווח התארגנות בין תורים (דקות):</span>
          <select
            value={draft.bufferMinutes || 0}
            onChange={(e) => setDraft({ ...draft, bufferMinutes: Number(e.target.value) })}
            style={{ padding: '0.4rem 0.65rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
          >
            <option value={0}>ללא מרווח</option>
            <option value={5}>5 דקות</option>
            <option value={10}>10 דקות</option>
            <option value={15}>15 דקות</option>
            <option value={30}>30 דקות</option>
          </select>
        </div>
      </section>

      {/* 5. Rules: Approval, Cancellation & Deposit */}
      <section style={cardStyle}>
        <div style={sectionTitleStyle}>🛡️ אישורים, מדיניות ביטול ומקדמה</div>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.86rem', fontWeight: 600 }}>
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
  marginTop: '0.15rem',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.68rem 0.85rem',
  borderRadius: '12px',
  border: '1px solid #cbd5e1',
  fontSize: '0.9rem',
  boxSizing: 'border-box',
};

const primarySmallBtn: React.CSSProperties = {
  padding: '0.48rem 0.85rem',
  borderRadius: '10px',
  border: 'none',
  background: '#0f172a',
  color: '#ffffff',
  fontWeight: 700,
  fontSize: '0.8rem',
  cursor: 'pointer',
};

const secondarySmallBtn: React.CSSProperties = {
  padding: '0.48rem 0.8rem',
  borderRadius: '10px',
  border: '1px solid #cbd5e1',
  background: '#ffffff',
  color: '#0f172a',
  fontWeight: 700,
  fontSize: '0.8rem',
  cursor: 'pointer',
};
