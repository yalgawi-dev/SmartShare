import type { Metadata } from 'next';
import Link from 'next/link';
import { buildSharePageMetadata, resolveShortShareCode } from '@/utils/shareMetadataBuilder';
import SharePageClient from '@/app/share/[token]/SharePageClient';

interface ShortShareRouteProps {
  params: Promise<{ code: string }>;
}

export async function generateMetadata({ params }: ShortShareRouteProps): Promise<Metadata> {
  const { code } = await params;
  const resolved = await resolveShortShareCode(code);
  if (!resolved) {
    return {
      title: 'MySpace — קישור משותף',
      description: 'צפייה מאובטחת במסמכים ותיקיות משותפות באפליקציית MySpace.',
    };
  }
  return buildSharePageMetadata(resolved.token, resolved.campaignCode, `/s/${encodeURIComponent(code)}`);
}

export default async function ShortSharePage({ params }: ShortShareRouteProps) {
  const { code } = await params;
  const resolved = await resolveShortShareCode(code);

  if (!resolved) {
    return (
      <div
        dir="rtl"
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background: 'linear-gradient(145deg, #f8fafc 0%, #eff6ff 100%)',
        }}
      >
        <div
          style={{
            maxWidth: '380px',
            width: '100%',
            background: '#ffffff',
            borderRadius: '24px',
            padding: '28px 24px',
            textAlign: 'center',
            boxShadow: '0 16px 40px rgba(15, 23, 42, 0.08)',
            border: '1px solid #e2e8f0',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '10px' }}>🔗</div>
          <h1 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', margin: '0 0 8px' }}>
            הקישור לא נמצא או שפג תוקפו
          </h1>
          <p style={{ fontSize: '0.86rem', color: '#475569', margin: '0 0 20px', lineHeight: 1.5 }}>
            ייתכן שהקישור בוטל על ידי בעל המרחב או שהכתובת שגויה.
          </p>
          <Link
            href="/"
            style={{
              display: 'inline-block',
              padding: '10px 22px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: '0.86rem',
              textDecoration: 'none',
            }}
          >
            מעבר אל MySpace
          </Link>
        </div>
      </div>
    );
  }

  return <SharePageClient token={resolved.token} initialCampaignCode={resolved.campaignCode} />;
}
