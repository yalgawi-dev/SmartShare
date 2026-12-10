import type { Metadata } from 'next';
import { adminDb } from '@/lib/firebaseAdmin';

const SITE_URL = 'https://smart-share-tvwn-delta.vercel.app';

/**
 * Resolves a short URL segment (`k8m2p9` or `k8m2p9-1`) into `{ token, campaignCode }`
 * by querying `shared_links` where `shortCode == "k8m2p9"`.
 */
export async function resolveShortShareCode(
  rawCode: string
): Promise<{ token: string; campaignCode: string } | null> {
  const clean = (rawCode || '').trim();
  if (!clean) return null;

  const dashIdx = clean.indexOf('-');
  const shortCode = (dashIdx >= 0 ? clean.slice(0, dashIdx) : clean).toLowerCase();
  const campaignCode = dashIdx >= 0 ? clean.slice(dashIdx + 1).trim() : '';

  if (!shortCode) return null;

  try {
    const snap = await adminDb
      .collection('shared_links')
      .where('shortCode', '==', shortCode)
      .limit(1)
      .get();

    if (!snap.empty) {
      return { token: snap.docs[0].id, campaignCode };
    }
  } catch (err) {
    console.warn('[ShortShare] Firestore shortCode lookup failed:', err);
  }

  return null;
}

/**
 * Single Source of Truth (DRY) for Open Graph & Twitter metadata
 * shared by both `/share/[token]` and `/s/[code]`.
 */
export async function buildSharePageMetadata(
  token: string,
  campaignCode: string,
  canonicalPath?: string
): Promise<Metadata> {
  let title = 'MySpace — צפייה במסמך משותף';
  let description = 'צפייה מאובטחת במסמכים ותיקיות משותפות באפליקציית MySpace (ללא צורך בהרשמה).';

  const ogParams = new URLSearchParams({ token, v: '7' });
  if (campaignCode) ogParams.set('c', campaignCode);
  const ogBannerUrl = `${SITE_URL}/api/og/share?${ogParams.toString()}`;

  try {
    const snap = await adminDb.collection('shared_links').doc(token).get();
    if (snap.exists) {
      const data = snap.data() as Record<string, any>;
      const icon = data?.itemType === 'folder' ? '📁' : '📄';
      const isPersonalRecipient = Boolean(data?.recipientId || data?.recipientName);

      if (isPersonalRecipient) {
        // Personal 1-on-1 recipient link: clean, respectful, zero public Facebook ad leakage!
        const recName = typeof data?.recipientName === 'string' ? data.recipientName.trim() : '';
        const spaceOrItem = String(data?.name || data?.spaceTitle || 'מסמך משותף').trim();
        title = `${icon} ${spaceOrItem} — שיתוף אישי | MySpace`;
        description = recName
          ? `שלום ${recName} • שיתוף מאובטח של מסמכים ושרטוטים מתוך "${spaceOrItem}" באפליקציית MySpace (ללא צורך בהרשמה)`
          : `שיתוף אישי ומאובטח של מסמכים ושרטוטים מתוך "${spaceOrItem}" באפליקציית MySpace (ללא צורך בהרשמה)`;
      } else {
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
    }
  } catch (err) {
    console.warn('[ShareMetadata] Error generating share metadata:', err);
  }

  const shareUrl = canonicalPath
    ? `${SITE_URL}${canonicalPath}`
    : `${SITE_URL}/share/${token}${campaignCode ? `?c=${encodeURIComponent(campaignCode)}` : ''}`;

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
