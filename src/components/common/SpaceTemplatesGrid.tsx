'use client';

import React from 'react';

export interface SpaceTemplateDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
  badge?: string;
  accent: string;
  accentSoft: string;
  gradient: string;
  features: string[];
  seedShelves?: Array<{
    id: string;
    name: string;
    icon: string;
    color: string;
    allowedPartners: string[];
    isSystemBuiltIn?: boolean;
  }>;
}

export const SPACE_TEMPLATES: SpaceTemplateDef[] = [
  {
    id: 'coparenting',
    title: 'הורות משותפת וגירושים',
    desc: 'זמני שהות והחלפות ימים, מסמכי ילדים, הוצאות משותפות ותקשורת מתועדת.',
    icon: '👨‍👩‍👧‍👦',
    badge: 'ייעודי ✨',
    accent: '#4f46e5',
    accentSoft: '#eef2ff',
    gradient: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
    features: ['smart_calendar', 'vault', 'scanner', 'finance', 'partners', 'chat'],
    seedShelves: [
      { id: 'shelf-coparent-agreements', name: 'הסכמים ופסקי דין', icon: '⚖️', color: '#4f46e5', allowedPartners: [] },
      { id: 'shelf-coparent-children', name: 'מסמכי ילדים', icon: '👧', color: '#0891b2', allowedPartners: [] },
      { id: 'shelf-coparent-expenses', name: 'קבלות והוצאות חריגות', icon: '🧾', color: '#059669', allowedPartners: [] },
    ],
  },
  {
    id: 'rental',
    title: 'שכירות ונכסים',
    desc: 'דירות וחוזים, אחוזי שותפים לכל נכס, פורטל לשוכר, חשבונות ותחזוקה.',
    icon: '🏠',
    badge: 'ייעודי ✨',
    accent: '#0f766e',
    accentSoft: '#f0fdfa',
    gradient: 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)',
    features: ['finance', 'vault', 'scanner', 'partners', 'smart_calendar', 'chat'],
    seedShelves: [
      { id: 'shelf-rental-contracts', name: 'חוזים וערבויות', icon: '📄', color: '#0f766e', allowedPartners: [], isSystemBuiltIn: true },
      { id: 'shelf-rental-utilities', name: 'חשבונות ומונים', icon: '⚡', color: '#0284c7', allowedPartners: [], isSystemBuiltIn: true },
      { id: 'shelf-rental-maintenance', name: 'תיקונים ותחזוקה', icon: '🔧', color: '#d97706', allowedPartners: [], isSystemBuiltIn: true },
    ],
  },
  {
    id: 'booking_studio',
    title: 'עסק, תורים ולקוחות',
    desc: 'יומן תורים לבעלי מקצוע, דף הזמנה ב-3 קליקים, ניהול לקוחות והתראות Push.',
    icon: '💈',
    badge: 'ייעודי ✨',
    accent: '#2563eb',
    accentSoft: '#eff6ff',
    gradient: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%)',
    features: ['booking', 'clients_crm'],
  },
  {
    id: 'finance',
    title: 'ניהול הוצאות והתחשבנויות',
    desc: 'סריקת קבלות, הזנה ידנית, חלוקת הוצאות בין שותפים ומעקב התחשבנות ברור.',
    icon: '💰',
    badge: 'ייעודי ✨',
    accent: '#059669',
    accentSoft: '#d1fae5',
    gradient: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
    features: ['finance', 'scanner', 'partners', 'vault', 'fileshare', 'chat'],
    seedShelves: [
      { id: 'shelf-finance-receipts', name: 'קבלות וחשבוניות', icon: '🧾', color: '#059669', allowedPartners: [] },
      { id: 'shelf-finance-agreements', name: 'הסכמים וחוזים', icon: '📄', color: '#0284c7', allowedPartners: [] },
      { id: 'shelf-finance-reports', name: 'דוחות ואישורים', icon: '📊', color: '#7c3aed', allowedPartners: [] },
    ],
  },
];

export const CUSTOM_TEMPLATE: SpaceTemplateDef = {
  id: 'custom',
  title: 'הרכב בעצמך (Custom)',
  desc: 'מרחב נקי לגמרי. התחל מאפס והוסף רק את הכלים שתרצה ממחסן הכלים.',
  icon: '🧩',
  accent: '#334155',
  accentSoft: '#f1f5f9',
  gradient: 'linear-gradient(135deg, #334155 0%, #475569 100%)',
  features: [],
};

export const ALL_SPACE_TEMPLATES: SpaceTemplateDef[] = [...SPACE_TEMPLATES, CUSTOM_TEMPLATE];

interface SpaceTemplatesGridProps {
  onSelectTemplate: (template: SpaceTemplateDef) => void;
  highlightedId?: string | null;
  heading?: string;
  subheading?: string;
  showTrustCue?: boolean;
  showCustomLink?: boolean;
}

export function SpaceTemplatesGrid({
  onSelectTemplate,
  highlightedId = null,
  heading,
  subheading,
  showTrustCue = true,
  showCustomLink = true,
}: SpaceTemplatesGridProps) {
  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {(heading || subheading) && (
        <div style={{ textAlign: 'right', padding: '0 0.15rem' }}>
          {heading && (
            <h2 style={{ margin: 0, fontSize: '1.18rem', fontWeight: 900, color: '#0f172a', letterSpacing: '-0.01em' }}>
              {heading}
            </h2>
          )}
          {subheading && (
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: '#475569', lineHeight: 1.45 }}>
              {subheading}
            </p>
          )}
        </div>
      )}

      {showTrustCue && (
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '0.65rem 0.9rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.55rem',
            fontSize: '0.78rem',
            color: '#334155',
            lineHeight: 1.45,
          }}
        >
          <span style={{ fontSize: '1rem', flexShrink: 0 }}>🔒</span>
          <span>
            <strong>פרטי שלך בלבד</strong> עד שתזמין שותפים • אין חיובים אוטומטיים, וכל פעולה ניתנת לעריכה או מחיקה בכל רגע.
          </span>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {SPACE_TEMPLATES.map((t) => {
          const isHighlighted = highlightedId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTemplate(t)}
              style={{
                width: '100%',
                textAlign: 'right',
                background: '#ffffff',
                borderRadius: '20px',
                padding: '1.05rem 1.1rem',
                border: isHighlighted ? `2px solid ${t.accent}` : '1px solid #cbd5e1',
                boxShadow: isHighlighted
                  ? `0 12px 28px ${t.accent}28`
                  : '0 6px 18px rgba(15, 23, 42, 0.05)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.9rem',
                transition: 'transform 0.15s ease, box-shadow 0.15s ease',
              }}
            >
              <div
                style={{
                  width: '52px',
                  height: '52px',
                  borderRadius: '16px',
                  background: t.gradient,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.65rem',
                  flexShrink: 0,
                  boxShadow: `0 6px 16px ${t.accent}35`,
                }}
              >
                {t.icon}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '1rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25 }}>
                    {t.title}
                  </span>
                  {t.badge && (
                    <span
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: '999px',
                        background: t.accentSoft,
                        color: t.accent,
                        border: `1px solid ${t.accent}30`,
                      }}
                    >
                      {t.badge}
                    </span>
                  )}
                </div>
                <p style={{ margin: '0.3rem 0 0', fontSize: '0.8rem', color: '#475569', lineHeight: 1.4 }}>
                  {t.desc}
                </p>
              </div>

              <span style={{ fontSize: '1.1rem', color: '#94a3b8', fontWeight: 800, flexShrink: 0 }}>
                ←
              </span>
            </button>
          );
        })}
      </div>

      {showCustomLink && (
        <div style={{ textAlign: 'center', paddingTop: '0.35rem' }}>
          <button
            type="button"
            onClick={() => onSelectTemplate(CUSTOM_TEMPLATE)}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#64748b',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
              padding: '0.45rem 0.75rem',
              textDecoration: 'underline',
              textUnderlineOffset: '3px',
            }}
          >
            🧩 למתקדמים: הרכב מרחב מאפס (Custom)
          </button>
        </div>
      )}
    </div>
  );
}
