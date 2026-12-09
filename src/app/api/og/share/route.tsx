import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import { adminDb } from '@/lib/firebaseAdmin';
import { toSatoriRtlLine, wrapSatoriRtlLines } from '@/utils/ogRtlHelper';

import { SHARE_CARD_CTA_PRESETS } from '@/utils/fileShareUtils';

export const runtime = 'nodejs';

const HEEBO_MEDIUM_URL =
  'https://fonts.gstatic.com/s/heebo/v28/NGSpv5_NC0k9P_v6ZUCbLRAHxK1Euyyccg.ttf';
const HEEBO_EXTRABOLD_URL =
  'https://fonts.gstatic.com/s/heebo/v28/NGSpv5_NC0k9P_v6ZUCbLRAHxK1ECSuccg.ttf';

let cachedFontMedium: ArrayBuffer | null = null;
let cachedFontExtraBold: ArrayBuffer | null = null;
let cachedLogoDataUri: string | null = null;

async function loadFonts() {
  if (!cachedFontMedium || !cachedFontExtraBold) {
    const [medRes, boldRes] = await Promise.all([
      fetch(HEEBO_MEDIUM_URL, { next: { revalidate: 86400 } }),
      fetch(HEEBO_EXTRABOLD_URL, { next: { revalidate: 86400 } }),
    ]);
    if (medRes.ok) cachedFontMedium = await medRes.arrayBuffer();
    if (boldRes.ok) cachedFontExtraBold = await boldRes.arrayBuffer();
  }
  const fonts: Array<{ name: string; data: ArrayBuffer; weight: 500 | 800; style: 'normal' }> = [];
  if (cachedFontMedium) {
    fonts.push({ name: 'Heebo', data: cachedFontMedium, weight: 500, style: 'normal' });
  }
  if (cachedFontExtraBold) {
    fonts.push({ name: 'Heebo', data: cachedFontExtraBold, weight: 800, style: 'normal' });
  }
  return fonts;
}

function loadMySpaceLogoDataUri(): string | null {
  if (cachedLogoDataUri) return cachedLogoDataUri;
  try {
    const logoPath = path.join(process.cwd(), 'public', 'myspace_logo.png');
    const buf = fs.readFileSync(logoPath);
    const isJpeg = buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8;
    const mime = isJpeg ? 'image/jpeg' : 'image/png';
    cachedLogoDataUri = `data:${mime};base64,${buf.toString('base64')}`;
    return cachedLogoDataUri;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = (searchParams.get('token') || '').trim();
  const campaignCode = (searchParams.get('c') || '').trim();

  let projectTitle = 'מסמכים ותוכניות משותפות';
  let subjectLabel = '';
  let customAdText = '';
  let customCtaText: string = SHARE_CARD_CTA_PRESETS[0];
  let filesCount = 0;

  if (token) {
    try {
      const snap = await adminDb.collection('shared_links').doc(token).get();
      if (snap.exists) {
        const data = snap.data() as Record<string, any>;
        const rawTitle = (data?.spaceTitle || data?.name || '').toString().trim();
        if (rawTitle) projectTitle = rawTitle;

        const cards = data?.campaignCards && typeof data.campaignCards === 'object' ? data.campaignCards : {};
        const activeCard = campaignCode && cards[campaignCode] ? cards[campaignCode] : null;
        const tags = data?.subjectTags && typeof data.subjectTags === 'object' ? data.subjectTags : {};

        if (activeCard?.subject && typeof activeCard.subject === 'string' && activeCard.subject.trim()) {
          subjectLabel = activeCard.subject.trim();
        } else if (
          campaignCode &&
          typeof tags[campaignCode] === 'string' &&
          tags[campaignCode].trim() &&
          !tags[campaignCode].startsWith('מודעה:')
        ) {
          subjectLabel = tags[campaignCode].trim();
        } else if (typeof data?.shareSubject === 'string' && data.shareSubject.trim()) {
          subjectLabel = data.shareSubject.trim();
        }

        if (activeCard?.adText && typeof activeCard.adText === 'string' && activeCard.adText.trim()) {
          customAdText = activeCard.adText.trim();
        } else if (typeof data?.shareAdText === 'string' && data.shareAdText.trim()) {
          customAdText = data.shareAdText.trim();
        }

        if (activeCard?.ctaText && typeof activeCard.ctaText === 'string' && activeCard.ctaText.trim()) {
          customCtaText = activeCard.ctaText.trim();
        } else if (typeof data?.shareCtaText === 'string' && data.shareCtaText.trim()) {
          customCtaText = data.shareCtaText.trim();
        }

        if (Array.isArray(data?.folderFiles)) {
          filesCount = data.folderFiles.length;
        } else if (data?.itemType === 'file') {
          filesCount = 1;
        }
      }
    } catch (err) {
      console.warn('[OG Share] Firestore metadata lookup failed, using brand fallback:', err);
    }
  }

  const [fonts, logoDataUri] = await Promise.all([
    loadFonts(),
    Promise.resolve(loadMySpaceLogoDataUri()),
  ]);

  // Strict center 566px safe-zone wrapping so Facebook Mobile's 1:1 square crop (630x630)
  // AND Facebook Desktop / WhatsApp 1.91:1 wide view BOTH show 100% of the content with ZERO clipping!
  const titleLines = wrapSatoriRtlLines(projectTitle, 18, 2);
  const adLines = customAdText
    ? wrapSatoriRtlLines(customAdText, 30, 3)
    : [toSatoriRtlLine('מסמכים, תוכניות ושרטוטים מאובטחים')];
  const subjectVisual = subjectLabel ? toSatoriRtlLine(`תחום: ${subjectLabel}`) : '';
  const ctaVisual = toSatoriRtlLine(customCtaText);
  const filesPillVisual =
    filesCount > 1
      ? toSatoriRtlLine(`קישור מאובטח ללא הרשמה • ${filesCount} קבצים`)
      : filesCount === 1
      ? toSatoriRtlLine('קישור מאובטח ללא הרשמה • מסמך זמין')
      : toSatoriRtlLine('קישור מאובטח ללא הרשמה');

  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(145deg, #070d1f 0%, #0f1e45 50%, #1d4ed8 100%)',
          fontFamily: 'Heebo',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Ambient Apple-style radial lighting */}
        <div
          style={{
            position: 'absolute',
            top: '-140px',
            left: '50%',
            marginLeft: '-320px',
            width: '640px',
            height: '420px',
            borderRadius: '999px',
            background: 'radial-gradient(circle, rgba(56,189,248,0.22) 0%, rgba(56,189,248,0) 70%)',
            display: 'flex',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: '-180px',
            left: '50%',
            marginLeft: '-360px',
            width: '720px',
            height: '420px',
            borderRadius: '999px',
            background: 'radial-gradient(circle, rgba(99,102,241,0.26) 0%, rgba(99,102,241,0) 70%)',
            display: 'flex',
          }}
        />

        {/* UNIVERSAL CENTER SAFE-ZONE CARD (566 x 558 — 100% visible inside both 630x630 Mobile Square & 1200x630 Wide!) */}
        <div
          style={{
            width: '566px',
            height: '558px',
            borderRadius: '40px',
            background: 'rgba(255, 255, 255, 0.08)',
            border: '1.5px solid rgba(255, 255, 255, 0.22)',
            boxShadow: '0 28px 70px rgba(0, 0, 0, 0.42)',
            padding: '34px 36px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {/* TOP BRAND HEADER: MySpace Logo + Name */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '16px',
            }}
          >
            <div
              style={{
                width: '76px',
                height: '76px',
                borderRadius: '22px',
                background: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 10px 26px rgba(0, 0, 0, 0.28)',
                overflow: 'hidden',
              }}
            >
              {logoDataUri ? (
                <img
                  src={logoDataUri}
                  width={70}
                  height={70}
                  style={{ objectFit: 'contain', borderRadius: '18px' }}
                />
              ) : (
                <div style={{ fontSize: '28px', fontWeight: 800, color: '#1d4ed8' }}>MS</div>
              )}
            </div>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
              }}
            >
              <div
                style={{
                  fontSize: '34px',
                  fontWeight: 800,
                  color: '#ffffff',
                  letterSpacing: '-0.02em',
                  lineHeight: 1.05,
                  display: 'flex',
                }}
              >
                MySpace
              </div>
              <div
                style={{
                  fontSize: '15px',
                  fontWeight: 500,
                  color: '#93c5fd',
                  marginTop: '3px',
                  display: 'flex',
                }}
              >
                Smart Document Sharing
              </div>
            </div>
          </div>

          {/* CENTER HERO: Subject Pill + Project Title + Subtitle */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              gap: '12px',
            }}
          >
            {subjectVisual ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '8px 22px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.22)',
                  border: '1.5px solid rgba(125, 211, 252, 0.55)',
                  color: '#e0f2fe',
                  fontSize: '23px',
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>{subjectVisual}</span>
                <div
                  style={{
                    width: '10px',
                    height: '10px',
                    borderRadius: '999px',
                    background: '#22c55e',
                    display: 'flex',
                  }}
                />
              </div>
            ) : null}

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '2px',
              }}
            >
              {titleLines.map((line, idx) => (
                <div
                  key={idx}
                  style={{
                    fontSize: customAdText ? '42px' : titleLines.length > 1 ? '46px' : '54px',
                    fontWeight: 800,
                    color: '#ffffff',
                    lineHeight: 1.15,
                    textAlign: 'center',
                    display: 'flex',
                  }}
                >
                  {line}
                </div>
              ))}
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '4px',
                marginTop: customAdText ? '4px' : '0px',
              }}
            >
              {adLines.map((line, idx) => (
                <div
                  key={idx}
                  style={{
                    fontSize: customAdText ? '25px' : '23px',
                    fontWeight: 500,
                    color: customAdText ? '#f8fafc' : '#cbd5e1',
                    lineHeight: 1.32,
                    textAlign: 'center',
                    display: 'flex',
                  }}
                >
                  {line}
                </div>
              ))}
            </div>
          </div>

          {/* BOTTOM FOOTER: CTA Button + File Count */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
              width: '100%',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '14px 34px',
                borderRadius: '20px',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: '23px',
                fontWeight: 800,
                whiteSpace: 'nowrap',
                boxShadow: '0 10px 28px rgba(0, 0, 0, 0.28)',
              }}
            >
              {ctaVisual}
            </div>

            <div
              style={{
                fontSize: '19px',
                fontWeight: 500,
                color: '#93c5fd',
                whiteSpace: 'nowrap',
                display: 'flex',
              }}
            >
              {filesPillVisual}
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts,
      headers: {
        'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
      },
    }
  );
}
