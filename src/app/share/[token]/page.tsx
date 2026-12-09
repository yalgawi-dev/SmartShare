import type { Metadata } from 'next';
import { adminDb } from '@/lib/firebaseAdmin';
import SharePageClient from './SharePageClient';

interface SharePageRouteProps {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ c?: string; subject?: string }>;
}

const SITE_URL = 'https://smart-share-tvwn-delta.vercel.app';

export async function generateMetadata({
  params,
  searchParams,
}: SharePageRouteProps): Promise<Metadata> {
  const { token } = await params;
  const sp = await searchParams;
  const campaignCode = typeof sp?.c === 'string' ? sp.c.trim() : '';

  let title = 'MySpace — צפייה במסמך משותף';
  let description = 'צפייה מאובטחת במסמכים ותיקיות משותפות באפליקציית MySpace (ללא צורך בהרשמה).';

  const ogParams = new URLSearchParams({ token, v: '3' });
  if (campaignCode) ogParams.set('c', campaignCode);
  const ogBannerUrl = `${SITE_URL}/api/og/share?${ogParams.toString()}`;

  try {
    const snap = await adminDb.collection('shared_links').doc(token).get();
    if (snap.exists) {
      const data = snap.data() as Record<string, any>;
      const icon = data?.itemType === 'folder' ? '📁' : '📄';

      const cards = data?.campaignCards && typeof data.campaignCards === 'object' ? data.campaignCards : {};
      const tags = data?.subjectTags && typeof data.subjectTags === 'object' ? data.subjectTags : {};
      const activeCard = campaignCode && cards[campaignCode] ? cards[campaignCode] : null;

      const resolvedSubject = (
        activeCard?.subject ||
        (campaignCode && typeof tags[campaignCode] === 'string' && !tags[campaignCode].startsWith('מודעה:')
          ? tags[campaignCode]
          : '') ||
        (typeof data?.shareSubject === 'string' ? data.shareSubject : '')
      ).trim();

      const resolvedAdText = (
        activeCard?.adText ||
        (typeof data?.shareAdText === 'string' ? data.shareAdText : '')
      ).trim();

      const subjectPrefix = resolvedSubject ? `${resolvedSubject} — ` : '';
      if (data?.name) {
        title = `${icon} ${subjectPrefix}${data.name} | MySpace`;
      } else if (resolvedSubject) {
        title = `${icon} ${resolvedSubject} | MySpace`;
      }

      if (resolvedAdText) {
        description = `${resolvedAdText} • צפייה מאובטחת ב-MySpace ללא הרשמה`;
      } else if (data?.spaceTitle) {
        description = `צפייה מאובטחת במסמכים ושרטוטים מתוך "${data.spaceTitle}" • נשלח באמצעות אפליקציית MySpace (ללא צורך בהרשמה)`;
      }
    }
  } catch (err) {
    console.warn('Error generating per-campaign share metadata:', err);
  }

  const shareUrl = `${SITE_URL}/share/${token}${campaignCode ? `?c=${encodeURIComponent(campaignCode)}` : ''}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: shareUrl,
      siteName: 'MySpace',
      images: [
        {
          url: ogBannerUrl,
          width: 1200,
          height: 630,
          type: 'image/png',
          alt: title,
        },
      ],
      type: 'website',
      locale: 'he_IL',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogBannerUrl],
    },
  };
}

export default async function PublicSharePage({ params }: SharePageRouteProps) {
  const { token } = await params;
  return <SharePageClient token={token} />;
}
