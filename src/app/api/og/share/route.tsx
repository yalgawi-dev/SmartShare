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
  let isPersonalRecipient = false;
  let personalRecipientName = '';
  let filesCount = 0;

  if (token) {
    try {
      const snap = await adminDb.collection('shared_links').doc(token).get();
      if (snap.exists) {
        const data = snap.data() as Record<string, any>;
        const rawTitle = (data?.spaceTitle || data?.name || '').toString().trim();
        if (rawTitle) projectTitle = rawTitle;

        isPersonalRecipient = Boolean(data?.recipientId || data?.recipientName);
        personalRecipientName = typeof data?.recipientName === 'string' ? data.recipientName.trim() : '';

        if (isPersonalRecipient) {
          // Strict Decoupling: Personal 1-on-1 link gets a clean personal card — NEVER public Facebook ad copy!
          customAdText = '';
          subjectLabel = '';
          customCtaText = 'פתח קבצים לצפייה';
        } else {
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

  // Apple 1-Second Stop-Scroll Hierarchy:
  // - Personal 1-on-1 link: clean personal showcase ("עבור: <name>" + Project Title + "פתח קבצים לצפייה")
  // - Public campaign link: Ad copy as BOLD HERO HEADLINE + Subject/Project context pill
  const brandSubVisual = toSatoriRtlLine(isPersonalRecipient ? '• שיתוף אישי' : '• שיתוף מאובטח');
  const rawContextPill = isPersonalRecipient
    ? personalRecipientName
      ? `עבור: ${personalRecipientName}`
      : 'שיתוף אישי ומאובטח'
    : customAdText
    ? [subjectLabel ? `תחום: ${subjectLabel}` : '', projectTitle].filter(Boolean).join(' • ')
    : subjectLabel
    ? `תחום: ${subjectLabel}`
    : '';
  const contextPillVisual = rawContextPill
    ? toSatoriRtlLine(rawContextPill.length > 34 ? `${rawContextPill.slice(0, 33).trim()}...` : rawContextPill)
    : '';

  const heroAdLines = customAdText ? wrapSatoriRtlLines(customAdText, 34, 2) : [];
  const titleLines = wrapSatoriRtlLines(projectTitle, 28, 2);
  const defaultSubVisual = toSatoriRtlLine('מסמכים, תוכניות ושרטוטים מאובטחים');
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
            top: '-150px',
            left: '50%',
            marginLeft: '-400px',
            width: '800px',
            height: '420px',
            borderRadius: '999px',
            background: 'radial-gradient(circle, rgba(56,189,248,0.24) 0%, rgba(56,189,248,0) 70%)',
            display: 'flex',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: '-180px',
            left: '50%',
            marginLeft: '-420px',
            width: '840px',
            height: '420px',
            borderRadius: '999px',
            background: 'radial-gradient(circle, rgba(99,102,241,0.28) 0%, rgba(99,102,241,0) 70%)',
            display: 'flex',
          }}
        />

        {/* FULL-BLEED 1.91:1 WIDE APPLE HERO CARD (1104 x 554 inside 1200 x 630 — ZERO top/bottom crop & ZERO empty side margins in Facebook Feed!) */}
        <div
          style={{
            width: '1104px',
            height: '554px',
            borderRadius: '44px',
            background: 'rgba(255, 255, 255, 0.08)',
            border: '2px solid rgba(255, 255, 255, 0.22)',
            boxShadow: '0 32px 80px rgba(0, 0, 0, 0.45)',
            padding: '38px 54px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {/* TOP BAR: Context Pill (left) + MySpace Brand (right) */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: contextPillVisual ? 'space-between' : 'center',
              width: '100%',
              gap: '20px',
            }}
          >
            {contextPillVisual ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '10px 26px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.22)',
                  border: '1.5px solid rgba(125, 211, 252, 0.55)',
                  color: '#e0f2fe',
                  fontSize: '25px',
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>{contextPillVisual}</span>
                <div
                  style={{
                    width: '12px',
                    height: '12px',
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
                flexDirection: 'row',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  fontSize: '22px',
                  fontWeight: 500,
                  color: '#93c5fd',
                  whiteSpace: 'nowrap',
                  display: 'flex',
                }}
              >
                {brandSubVisual}
              </div>
              <div
                style={{
                  fontSize: '34px',
                  fontWeight: 800,
                  color: '#ffffff',
                  letterSpacing: '-0.02em',
                  display: 'flex',
                }}
              >
                MySpace
              </div>
              <div
                style={{
                  width: '58px',
                  height: '58px',
                  borderRadius: '16px',
                  background: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 8px 22px rgba(0, 0, 0, 0.3)',
                  overflow: 'hidden',
                }}
              >
                {logoDataUri ? (
                  <img
                    src={logoDataUri}
                    width={52}
                    height={52}
                    style={{ objectFit: 'contain', borderRadius: '12px' }}
                  />
                ) : (
                  <div style={{ fontSize: '22px', fontWeight: 800, color: '#1d4ed8' }}>MS</div>
                )}
              </div>
            </div>
          </div>

          {/* CENTER HERO: Huge Bold Wide Stop-Scroll Headline */}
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
            {heroAdLines.length > 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                {heroAdLines.map((line, idx) => (
                  <div
                    key={idx}
                    style={{
                      fontSize: heroAdLines.length >= 2 ? '54px' : '62px',
                      fontWeight: 800,
                      color: '#ffffff',
                      lineHeight: 1.2,
                      textAlign: 'center',
                      display: 'flex',
                    }}
                  >
                    {line}
                  </div>
                ))}
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                {titleLines.map((line, idx) => (
                  <div
                    key={idx}
                    style={{
                      fontSize: titleLines.length > 1 ? '58px' : '68px',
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
                <div
                  style={{
                    fontSize: '28px',
                    fontWeight: 500,
                    color: '#cbd5e1',
                    textAlign: 'center',
                    display: 'flex',
                  }}
                >
                  {defaultSubVisual}
                </div>
              </div>
            )}
          </div>

          {/* BOTTOM FOOTER: Wide Glowing CTA Button + Trust Line */}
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
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '16px',
                padding: '18px 46px',
                borderRadius: '22px',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: '30px',
                fontWeight: 800,
                whiteSpace: 'nowrap',
                boxShadow: '0 14px 36px rgba(56, 189, 248, 0.38)',
              }}
            >
              <span style={{ color: '#2563eb', fontWeight: 800 }}>←</span>
              <span>{ctaVisual}</span>
            </div>

            <div
              style={{
                fontSize: '22px',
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
