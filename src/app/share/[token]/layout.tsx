import type { Metadata } from 'next';
import { adminDb } from '@/lib/firebaseAdmin';

interface Props {
  params: Promise<{ token: string }>;
}

const SITE_URL = 'https://smart-share-tvwn-delta.vercel.app';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  let title = 'MySpace — צפייה במסמך משותף';
  let description = 'צפייה מאובטחת במסמכים ותיקיות משותפות באפליקציית MySpace.';
  const ogBannerUrl = `${SITE_URL}/api/og/share?token=${encodeURIComponent(token)}&v=2`;

  try {
    const snap = await adminDb.collection('shared_links').doc(token).get();
    if (snap.exists) {
      const data = snap.data() as any;
      const icon = data?.itemType === 'folder' ? '📁' : '📄';
      const subjectPrefix = typeof data?.shareSubject === 'string' && data.shareSubject.trim() ? `${data.shareSubject.trim()} — ` : '';
      if (data?.name) {
        title = `${icon} ${subjectPrefix}${data.name} | MySpace`;
      } else if (subjectPrefix) {
        title = `${icon} ${data.shareSubject.trim()} | MySpace`;
      }
      if (data?.spaceTitle) {
        description = `צפייה מאובטחת במסמכים ושרטוטים מתוך "${data.spaceTitle}" • נשלח באמצעות אפליקציית MySpace (ללא צורך בהרשמה)`;
      }
    }
  } catch (err) {
    console.warn('Error generating share metadata:', err);
  }

  const shareUrl = `${SITE_URL}/share/${token}`;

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

export default function ShareTokenLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
