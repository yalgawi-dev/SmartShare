'use client';

import React from 'react';
import { SHARE_AD_MAX_CHARS, SHARE_CTA_MAX_CHARS, SHARE_CARD_CTA_PRESETS } from '@/utils/fileShareUtils';
import { ShareCardLivePreview } from './ShareCardLivePreview';

interface ShareQuickLinkTabProps {
  isEnabled: boolean;
  shareUrl: string;
  projectTitle: string;
  filesCount: number;
  shareSubject: string;
  onChangeShareSubject: (val: string) => void;
  shareAdText: string;
  onChangeShareAdText: (val: string) => void;
  shareCtaText: string;
  onChangeShareCtaText: (val: string) => void;
  copied: boolean;
  copiedUrlOnly?: boolean;
  scopeSummaryText: string;
  onEnableSharing: () => void;
  onCopy: () => void;
  onCopyUrlOnly?: () => void;
  onWhatsAppShare: () => void;
  onEmailShare: () => void;
  onNativeShare: () => void;
  onOpenSettingsTab: () => void;
}

export function ShareQuickLinkTab({
  isEnabled,
  shareUrl,
  projectTitle,
  filesCount,
  shareSubject,
  onChangeShareSubject,
  shareAdText,
  onChangeShareAdText,
  shareCtaText,
  onChangeShareCtaText,
  copied,
  copiedUrlOnly = false,
  scopeSummaryText,
  onEnableSharing,
  onCopy,
  onCopyUrlOnly,
  onWhatsAppShare,
  onEmailShare,
  onNativeShare,
  onOpenSettingsTab,
}: ShareQuickLinkTabProps) {
  if (!isEnabled) {
    return (
      <div
        style={{
          textAlign: 'center',
          padding: '1.6rem 1rem',
          borderRadius: '14px',
          border: '1px dashed var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.65rem',
        }}
      >
        <div style={{ fontSize: '2rem' }}>🔒</div>
        <div style={{ fontWeight: 800, fontSize: '0.94rem', color: 'var(--text-primary)' }}>
          הקישור הכללי כרגע כבוי
        </div>
        <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', maxWidth: '280px' }}>
          הפעל שיתוף חיצוני כדי לקבל קישור מהיר לשליחה לכל אחד ללא צורך בהרשמה.
        </div>
        <button
          type="button"
          onClick={onEnableSharing}
          style={{
            padding: '0.58rem 1.15rem',
            borderRadius: '10px',
            border: 'none',
            background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
            color: '#fff',
            fontWeight: 800,
            fontSize: '0.84rem',
            cursor: 'pointer',
          }}
        >
          🔓 הפעל קישור שיתוף
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Clean Scope Pill */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          padding: '0.6rem 0.75rem',
          borderRadius: '12px',
          background: 'rgba(59,130,246,0.06)',
          border: '1px solid rgba(59,130,246,0.18)',
          fontSize: '0.79rem',
        }}
      >
        <span style={{ fontWeight: 700, color: '#1e40af' }}>📦 {scopeSummaryText}</span>
        <button
          type="button"
          onClick={onOpenSettingsTab}
          style={{
            background: 'none',
            border: 'none',
            color: '#2563eb',
            fontWeight: 800,
            fontSize: '0.76rem',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          שנה בהגדרות ›
        </button>
      </div>

      {/* Optional Subject / Role Tag — embedded in URL so each supplier is automatically tagged when connecting! */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
        <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#334155' }}>
          🏷️ כותרת / נושא / תפקיד הספק (אופציונלי — למעקב מי התחבר):
        </label>
        <input
          type="text"
          value={shareSubject}
          onChange={(e) => onChangeShareSubject(e.target.value)}
          placeholder="למשל: קבלן שלד, חשמלאי, הצעת מחיר אינסטלציה..."
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '0.56rem 0.72rem',
            borderRadius: '11px',
            border: shareSubject.trim() ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
            background: '#ffffff',
            fontSize: '0.84rem',
            fontWeight: 700,
            color: '#0f172a',
          }}
        />
        {!shareSubject.trim() && shareAdText.trim() && (
          <div style={{ fontSize: '0.69rem', fontWeight: 700, color: '#b45309', marginTop: '2px' }}>
            💡 טיפ: מלא כאן את התחום (למשל &quot;חשמלאי&quot;) כדי שכל מי שייכנס מהקישור יתויג אוטומטית במקצוע הזה!
          </div>
        )}
      </div>

      {/* Apple-Grade Social Ad Card Builder (Facebook / WhatsApp preview card) */}
      {(() => {
        const used = shareAdText.length;
        const remaining = Math.max(0, SHARE_AD_MAX_CHARS - used);
        const pct = Math.min(100, Math.round((used / SHARE_AD_MAX_CHARS) * 100));
        const counterColor = remaining === 0 ? '#dc2626' : remaining <= 15 ? '#d97706' : '#059669';
        const barColor = remaining === 0 ? '#ef4444' : remaining <= 15 ? '#f59e0b' : '#3b82f6';
        const activeCta = shareCtaText || SHARE_CARD_CTA_PRESETS[0];

        return (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              padding: '0.68rem 0.78rem',
              borderRadius: '13px',
              background: 'linear-gradient(135deg, rgba(15,23,42,0.03), rgba(59,130,246,0.05))',
              border: '1px solid rgba(59,130,246,0.18)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#1e293b' }}>
                ✨ תוכן המודעה בתוך התמונה (פייסבוק / וואטסאפ):
              </label>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  color: counterColor,
                  background: '#ffffff',
                  border: `1px solid ${counterColor}33`,
                  padding: '2px 7px',
                  borderRadius: '999px',
                  whiteSpace: 'nowrap',
                }}
              >
                {remaining === 0 ? 'הגעת למקסימום (0 נותרו)' : `נשארו ${remaining} תווים`}
              </span>
            </div>

            <textarea
              rows={2}
              maxLength={SHARE_AD_MAX_CHARS}
              value={shareAdText}
              onChange={(e) => onChangeShareAdText(e.target.value.slice(0, SHARE_AD_MAX_CHARS))}
              placeholder="למשל: מחפש חשמלאי בניין מנוסה לבניית וילה בחדרה — מפרט ותוכניות בפנים"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '0.52rem 0.7rem',
                borderRadius: '10px',
                border: shareAdText.trim() ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                background: '#ffffff',
                fontSize: '0.82rem',
                fontWeight: 600,
                color: '#0f172a',
                resize: 'none',
                lineHeight: 1.4,
                fontFamily: 'inherit',
              }}
            />

            {/* Live progress bar */}
            <div style={{ width: '100%', height: '3.5px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  background: barColor,
                  borderRadius: '999px',
                  transition: 'width 0.15s ease, background 0.15s ease',
                }}
              />
            </div>

            {/* Editable CTA Button Text + Single-Row Horizontal Quick Presets (Apple iOS style) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.15rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#1e293b' }}>
                  🔘 טקסט הכפתור בתוך התמונה (ניתן לעריכה חופשית):
                </label>
                <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>
                  {Math.max(0, SHARE_CTA_MAX_CHARS - activeCta.length)} נותרו
                </span>
              </div>

              <input
                type="text"
                maxLength={SHARE_CTA_MAX_CHARS}
                value={shareCtaText}
                onChange={(e) => onChangeShareCtaText(e.target.value.slice(0, SHARE_CTA_MAX_CHARS))}
                placeholder={SHARE_CARD_CTA_PRESETS[0]}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '0.48rem 0.7rem',
                  borderRadius: '10px',
                  border: '1.5px solid #2563eb',
                  background: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  color: '#0f172a',
                }}
              />

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  flexWrap: 'nowrap',
                  overflowX: 'auto',
                  gap: '0.35rem',
                  paddingBottom: '2px',
                  WebkitOverflowScrolling: 'touch',
                  scrollbarWidth: 'none',
                }}
              >
                {SHARE_CARD_CTA_PRESETS.map((preset) => {
                  const isSelected = activeCta === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onChangeShareCtaText(preset)}
                      style={{
                        flexShrink: 0,
                        padding: '0.28rem 0.62rem',
                        borderRadius: '999px',
                        border: isSelected ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                        background: isSelected ? '#eff6ff' : '#ffffff',
                        color: isSelected ? '#1d4ed8' : '#475569',
                        fontSize: '0.7rem',
                        fontWeight: isSelected ? 800 : 600,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {isSelected ? '✓ ' : ''}{preset}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live 1:1 Card Preview (0ms real-time updates as user types!) */}
            <ShareCardLivePreview
              projectTitle={projectTitle}
              shareSubject={shareSubject}
              shareAdText={shareAdText}
              shareCtaText={activeCta}
              filesCount={filesCount}
            />

            {/* Clean 1-line Apple Tip for Facebook publishing */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.4rem',
                padding: '0.48rem 0.62rem',
                borderRadius: '10px',
                background: 'rgba(16, 185, 129, 0.08)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                fontSize: '0.71rem',
                color: '#065f46',
                lineHeight: 1.4,
                fontWeight: 600,
              }}
            >
              <span>💡</span>
              <span>
                <strong>איך לפרסם בפייסבוק בנייד:</strong> הדבק את הקישור ולחץ <strong>״סיום״</strong> — תוך 2 שניות הכרטיס המעוצב יקפוץ למטה, ואז לחץ <strong>״פרסם״</strong> (בנייד יש להשאיר את שורת הקישור כדי שהכרטיס יישאר; במחשב אפשר למחוק אותה לאחר הופעת הכרטיס).
              </span>
            </div>
          </div>
        );
      })()}

      {/* URL Box + Big Copy CTA */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.55rem',
          padding: '0.85rem',
          borderRadius: '14px',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
        }}
      >
        <div
          dir="ltr"
          style={{
            padding: '0.55rem 0.7rem',
            borderRadius: '9px',
            background: '#fff',
            border: '1px solid var(--border-color)',
            fontSize: '0.78rem',
            color: '#334155',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontFamily: 'monospace',
          }}
        >
          {shareUrl}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: onCopyUrlOnly ? '1fr 1fr' : '1fr', gap: '0.45rem' }}>
          {onCopyUrlOnly && (
            <button
              type="button"
              onClick={onCopyUrlOnly}
              style={{
                width: '100%',
                padding: '0.65rem 0.6rem',
                borderRadius: '11px',
                border: 'none',
                background: copiedUrlOnly ? '#16a34a' : 'linear-gradient(135deg, #0f766e, #0284c7)',
                color: '#fff',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              {copiedUrlOnly ? '✓ הקישור הועתק!' : '🔗 העתק קישור נקי'}
            </button>
          )}
          <button
            type="button"
            onClick={onCopy}
            style={{
              width: '100%',
              padding: '0.65rem 0.6rem',
              borderRadius: '11px',
              border: 'none',
              background: copied ? '#16a34a' : 'linear-gradient(135deg, #4f46e5, #2563eb)',
              color: '#fff',
              fontWeight: 800,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            {copied ? '✓ ההודעה הועתקה!' : '📋 העתק הודעה + קישור'}
          </button>
        </div>
      </div>

      {/* 3 Quick Share Actions in 1 Clean Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
        <button
          type="button"
          onClick={onWhatsAppShare}
          style={{
            padding: '0.6rem 0.4rem',
            borderRadius: '11px',
            border: '1px solid rgba(22,163,74,0.3)',
            background: 'rgba(22,163,74,0.09)',
            color: '#15803d',
            fontWeight: 800,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          💬 WhatsApp
        </button>
        <button
          type="button"
          onClick={onEmailShare}
          style={{
            padding: '0.6rem 0.4rem',
            borderRadius: '11px',
            border: '1px solid rgba(37,99,235,0.28)',
            background: 'rgba(37,99,235,0.08)',
            color: '#1d4ed8',
            fontWeight: 800,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          ✉️ מייל
        </button>
        <button
          type="button"
          onClick={onNativeShare}
          style={{
            padding: '0.6rem 0.4rem',
            borderRadius: '11px',
            border: '1px solid var(--border-color)',
            background: 'var(--bg-secondary)',
            color: 'var(--text-primary)',
            fontWeight: 800,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          🧭 עוד...
        </button>
      </div>
    </div>
  );
}
