import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import { adminDb } from '@/lib/firebaseAdmin';
import { toSatoriRtlLine, wrapSatoriRtlLines } from '@/utils/ogRtlHelper';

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
  let filesCount = 0;

  if (token) {
    try {
      const snap = await adminDb.collection('shared_links').doc(token).get();
      if (snap.exists) {
        const data = snap.data() as Record<string, any>;
        const rawTitle = (data?.spaceTitle || data?.name || '').toString().trim();
        if (rawTitle) projectTitle = rawTitle;

        // Resolve campaign label: ?c=<code> from subjectTags first, then default shareSubject
        const tags = data?.subjectTags && typeof data.subjectTags === 'object' ? data.subjectTags : {};
        if (campaignCode && typeof tags[campaignCode] === 'string' && tags[campaignCode].trim()) {
          subjectLabel = tags[campaignCode].trim();
        } else if (typeof data?.shareSubject === 'string' && data.shareSubject.trim()) {
          subjectLabel = data.shareSubject.trim();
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

  const titleLines = wrapSatoriRtlLines(projectTitle, 22, 2);
  const subtitleVisual = toSatoriRtlLine('צפייה מאובטחת במסמכים, תוכניות ושרטוטים');
  const badgeTopVisual = toSatoriRtlLine('שיתוף מסמכים מאובטח');
  const subjectVisual = subjectLabel ? toSatoriRtlLine(`תחום: ${subjectLabel}`) : '';
  const ctaVisual = toSatoriRtlLine('פתיחה מיידית • ללא הרשמה');
  const filesPillVisual =
    filesCount > 1
      ? toSatoriRtlLine(`${filesCount} קבצים זמינים`)
      : filesCount === 1
      ? toSatoriRtlLine('מסמך זמין לצפייה')
      : '';

  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '56px 64px',
          background: 'linear-gradient(135deg, #090f1f 0%, #132247 52%, #1d4ed8 100%)',
          fontFamily: 'Heebo',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Subtle decorative ambient glow orbs */}
        <div
          style={{
            position: 'absolute',
            top: '-120px',
            right: '-80px',
            width: '440px',
            height: '440px',
            borderRadius: '999px',
            background: 'radial-gradient(circle, rgba(56,189,248,0.22) 0%, rgba(56,189,248,0) 70%)',
            display: 'flex',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: '-140px',
            left: '-60px',
            width: '420px',
            height: '420px',
            borderRadius: '999px',
            background: 'radial-gradient(circle, rgba(99,102,241,0.28) 0%, rgba(99,102,241,0) 70%)',
            display: 'flex',
          }}
        />

        {/* LEFT SIDE: MySpace Brand Showcase Card */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            width: '320px',
            height: '440px',
            borderRadius: '36px',
            background: 'rgba(255, 255, 255, 0.09)',
            border: '1.5px solid rgba(255, 255, 255, 0.22)',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.35)',
            padding: '32px',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: '210px',
              height: '210px',
              borderRadius: '44px',
              background: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 16px 40px rgba(15, 23, 42, 0.35)',
              overflow: 'hidden',
              marginBottom: '26px',
            }}
          >
            {logoDataUri ? (
              <img
                src={logoDataUri}
                width={196}
                height={196}
                style={{ objectFit: 'contain', borderRadius: '38px' }}
              />
            ) : (
              <div style={{ fontSize: '64px', fontWeight: 800, color: '#1d4ed8' }}>MS</div>
            )}
          </div>

          <div
            style={{
              fontSize: '36px',
              fontWeight: 800,
              color: '#ffffff',
              letterSpacing: '-0.02em',
              marginBottom: '6px',
              display: 'flex',
            }}
          >
            MySpace
          </div>
          <div
            style={{
              fontSize: '18px',
              fontWeight: 500,
              color: '#93c5fd',
              display: 'flex',
            }}
          >
            Smart Document Sharing
          </div>
        </div>

        {/* RIGHT SIDE: RTL Project & Subject Details */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            flex: 1,
            height: '440px',
            paddingLeft: '48px',
          }}
        >
          {/* Top pills row */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '14px',
              width: '100%',
            }}
          >
            {subjectVisual ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '10px 24px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.22)',
                  border: '1.5px solid rgba(125, 211, 252, 0.55)',
                  color: '#e0f2fe',
                  fontSize: '24px',
                  fontWeight: 800,
                }}
              >
                {subjectVisual}
              </div>
            ) : null}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 22px',
                borderRadius: '999px',
                background: 'rgba(255, 255, 255, 0.12)',
                border: '1px solid rgba(255, 255, 255, 0.22)',
                color: '#f8fafc',
                fontSize: '21px',
                fontWeight: 500,
              }}
            >
              <span>{badgeTopVisual}</span>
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
          </div>

          {/* Main Hero Title + Subtitle */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              width: '100%',
              gap: '12px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                gap: '4px',
              }}
            >
              {titleLines.map((line, idx) => (
                <div
                  key={idx}
                  style={{
                    fontSize: '60px',
                    fontWeight: 800,
                    color: '#ffffff',
                    lineHeight: 1.15,
                    display: 'flex',
                  }}
                >
                  {line}
                </div>
              ))}
            </div>

            <div
              style={{
                fontSize: '28px',
                fontWeight: 500,
                color: '#cbd5e1',
                marginTop: '6px',
                display: 'flex',
              }}
            >
              {subtitleVisual}
            </div>
          </div>

          {/* Bottom CTA & File Count Bar */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '14px',
              width: '100%',
            }}
          >
            {filesPillVisual ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '14px 24px',
                  borderRadius: '18px',
                  background: 'rgba(15, 23, 42, 0.55)',
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  color: '#e2e8f0',
                  fontSize: '22px',
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                }}
              >
                {filesPillVisual}
              </div>
            ) : null}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '14px 28px',
                borderRadius: '18px',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: '23px',
                fontWeight: 800,
                whiteSpace: 'nowrap',
                boxShadow: '0 10px 28px rgba(0, 0, 0, 0.25)',
              }}
            >
              {ctaVisual}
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
