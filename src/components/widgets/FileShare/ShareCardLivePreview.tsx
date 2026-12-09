'use client';

import React from 'react';
import { SHARE_CARD_CTA_PRESETS } from '@/utils/fileShareUtils';

interface ShareCardLivePreviewProps {
  projectTitle: string;
  shareSubject: string;
  shareAdText: string;
  shareCtaText: string;
  filesCount: number;
}

/**
 * 1:1 live client-side mirror of `/api/og/share` (Apple Keynote Safe-Zone Card).
 * Updates instantaneously (0ms) as the user types so they see the exact
 * Facebook / WhatsApp card before pasting the link.
 */
export function ShareCardLivePreview({
  projectTitle,
  shareSubject,
  shareAdText,
  shareCtaText,
  filesCount,
}: ShareCardLivePreviewProps) {
  const cleanTitle = (projectTitle || 'מסמכים ותוכניות משותפות').trim();
  const cleanSubject = (shareSubject || '').trim();
  const cleanAd = (shareAdText || '').trim();
  const activeCta = (shareCtaText || SHARE_CARD_CTA_PRESETS[0]).trim();
  const trustFooter =
    filesCount > 1
      ? `קישור מאובטח ללא הרשמה • ${filesCount} קבצים`
      : filesCount === 1
      ? 'קישור מאובטח ללא הרשמה • מסמך זמין'
      : 'קישור מאובטח ללא הרשמה';

  // Apple 1-Second Hook hierarchy: when ad copy exists, the ad IS the bold Hero Headline
  // and projectTitle + subject sit cleanly above as a sleek context pill!
  const contextPill = cleanAd
    ? [cleanSubject ? `תחום: ${cleanSubject}` : '', cleanTitle].filter(Boolean).join(' • ')
    : cleanSubject
    ? `תחום: ${cleanSubject}`
    : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', marginTop: '0.15rem' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '0.71rem',
          fontWeight: 800,
          color: '#334155',
        }}
      >
        <span>👁️ תצוגה מקדימה חיה — כך ייראה הכרטיס בפייסבוק ובוואטסאפ:</span>
      </div>

      {/* Outer Facebook/WhatsApp preview frame */}
      <div
        style={{
          borderRadius: '16px',
          overflow: 'hidden',
          border: '1px solid #cbd5e1',
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
          background: '#f8fafc',
        }}
      >
        {/* 1:1 Safe-Zone Gradient Card */}
        <div
          dir="rtl"
          style={{
            background: 'linear-gradient(145deg, #070d1f 0%, #0f1e45 50%, #1d4ed8 100%)',
            padding: '14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '290px',
              borderRadius: '20px',
              background: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid rgba(255, 255, 255, 0.22)',
              boxShadow: '0 12px 30px rgba(0, 0, 0, 0.35)',
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '11px',
              textAlign: 'center',
            }}
          >
            {/* Compact Apple Luxury Brand Header */}
            <div style={{ display: 'flex', flexDirection: 'row-reverse', alignItems: 'center', gap: '7px' }}>
              <div
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '7px',
                  background: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  boxShadow: '0 3px 8px rgba(0,0,0,0.25)',
                  flexShrink: 0,
                }}
              >
                <img
                  src="/myspace_logo.png"
                  alt="MySpace"
                  style={{ width: '23px', height: '23px', objectFit: 'contain', borderRadius: '5px' }}
                />
              </div>
              <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#ffffff', letterSpacing: '-0.01em' }}>
                MySpace
              </span>
              <span style={{ fontSize: '0.62rem', color: '#93c5fd', fontWeight: 600 }}>• שיתוף מאובטח</span>
            </div>

            {/* Context Pill (Subject + Project when Ad is Hero) */}
            {contextPill && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.2)',
                  border: '1px solid rgba(125, 211, 252, 0.5)',
                  color: '#e0f2fe',
                  fontSize: '0.67rem',
                  fontWeight: 800,
                  maxWidth: '100%',
                }}
              >
                <span style={{ width: '6px', height: '6px', borderRadius: '999px', background: '#22c55e', flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {contextPill}
                </span>
              </div>
            )}

            {/* Center Hero: Ad Copy takes center stage when present! */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', padding: '2px 0' }}>
              {cleanAd ? (
                <div
                  style={{
                    fontSize: '1.04rem',
                    fontWeight: 900,
                    color: '#ffffff',
                    lineHeight: 1.28,
                    wordBreak: 'break-word',
                  }}
                >
                  {cleanAd}
                </div>
              ) : (
                <>
                  <div
                    style={{
                      fontSize: '1.2rem',
                      fontWeight: 900,
                      color: '#ffffff',
                      lineHeight: 1.18,
                      wordBreak: 'break-word',
                    }}
                  >
                    {cleanTitle}
                  </div>
                  <div
                    style={{
                      fontSize: '0.69rem',
                      fontWeight: 500,
                      color: '#cbd5e1',
                      lineHeight: 1.35,
                    }}
                  >
                    מסמכים, תוכניות ושרטוטים מאובטחים
                  </div>
                </>
              )}
            </div>

            {/* High-Contrast CTA Pill with Directional Arrow + Trust Footer */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', width: '100%' }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 16px',
                  borderRadius: '11px',
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.73rem',
                  fontWeight: 900,
                  boxShadow: '0 4px 16px rgba(56, 189, 248, 0.35)',
                  maxWidth: '100%',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                <span>{activeCta}</span>
                <span style={{ color: '#2563eb', fontWeight: 900 }}>←</span>
              </div>
              <div style={{ fontSize: '0.6rem', fontWeight: 600, color: '#93c5fd' }}>
                {trustFooter}
              </div>
            </div>
          </div>
        </div>

        {/* Simulated Facebook Link Footer Bar */}
        <div
          dir="rtl"
          style={{
            padding: '7px 11px',
            background: '#f1f5f9',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
          }}
        >
          <span style={{ fontSize: '0.62rem', color: '#64748b', direction: 'ltr', textAlign: 'right' }}>
            smart-share-tvwn-delta.vercel.app
          </span>
          <span
            style={{
              fontSize: '0.73rem',
              fontWeight: 800,
              color: '#0f172a',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            📁 {cleanSubject ? `${cleanSubject} — ` : ''}{cleanTitle} | MySpace
          </span>
        </div>
      </div>
    </div>
  );
}
