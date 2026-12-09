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
 * 1:1 live client-side mirror of `/api/og/share` (Apple Safe-Zone Card).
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
              maxWidth: '280px',
              borderRadius: '20px',
              background: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid rgba(255, 255, 255, 0.22)',
              boxShadow: '0 12px 30px rgba(0, 0, 0, 0.35)',
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px',
              textAlign: 'center',
            }}
          >
            {/* Brand Header */}
            <div style={{ display: 'flex', flexDirection: 'row-reverse', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '9px',
                  background: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  boxShadow: '0 4px 10px rgba(0,0,0,0.25)',
                  flexShrink: 0,
                }}
              >
                <img
                  src="/myspace_logo.png"
                  alt="MySpace"
                  style={{ width: '28px', height: '28px', objectFit: 'contain', borderRadius: '7px' }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', direction: 'ltr' }}>
                <span style={{ fontSize: '0.88rem', fontWeight: 900, color: '#ffffff', lineHeight: 1.05 }}>
                  MySpace
                </span>
                <span style={{ fontSize: '0.55rem', fontWeight: 600, color: '#93c5fd' }}>
                  Smart Document Sharing
                </span>
              </div>
            </div>

            {/* Subject Pill */}
            {cleanSubject && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.22)',
                  border: '1px solid rgba(125, 211, 252, 0.55)',
                  color: '#e0f2fe',
                  fontSize: '0.68rem',
                  fontWeight: 800,
                }}
              >
                <span style={{ width: '6px', height: '6px', borderRadius: '999px', background: '#22c55e' }} />
                <span>תחום: {cleanSubject}</span>
              </div>
            )}

            {/* Project Title + Custom Ad Text */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
              <div
                style={{
                  fontSize: cleanAd ? '1.05rem' : '1.22rem',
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
                  fontSize: cleanAd ? '0.74rem' : '0.68rem',
                  fontWeight: cleanAd ? 600 : 500,
                  color: cleanAd ? '#f8fafc' : '#cbd5e1',
                  lineHeight: 1.35,
                  wordBreak: 'break-word',
                }}
              >
                {cleanAd || 'מסמכים, תוכניות ושרטוטים מאובטחים'}
              </div>
            </div>

            {/* White CTA Pill + Trust Footer */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', width: '100%' }}>
              <div
                style={{
                  padding: '6px 14px',
                  borderRadius: '10px',
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.7rem',
                  fontWeight: 900,
                  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)',
                  maxWidth: '100%',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {activeCta}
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
