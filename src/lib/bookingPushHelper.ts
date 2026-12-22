import { adminDb, adminMessaging } from '@/lib/firebaseAdmin';
import { normalizePhone } from '@/utils/bookingSlots';

const PROD_ORIGIN = 'https://smart-share-tvwn-delta.vercel.app';

async function sendTokensPush(
  rawTokens: string[],
  params: {
    title: string;
    body: string;
    targetUrl: string;
    tag: string;
    type: string;
    spaceId?: string;
  }
) {
  const uniqueTokens = Array.from(new Set(rawTokens.map((t) => String(t || '').trim()).filter(Boolean)));
  if (uniqueTokens.length === 0) return;

  const iconUrl = `${PROD_ORIGIN}/myspace_logo.png`;
  try {
    await adminMessaging.sendEach(
      uniqueTokens.map((token) => ({
        token,
        notification: { title: params.title, body: params.body },
        data: {
          url: params.targetUrl,
          icon: iconUrl,
          spaceId: params.spaceId || '',
          type: params.type,
        },
        webpush: {
          headers: { Urgency: 'high', TTL: '86400' },
          notification: {
            title: params.title,
            body: params.body,
            icon: iconUrl,
            badge: 'https://smart-share-tvwn-delta.vercel.app/icons/calendar-badge-96x96.png',
            dir: 'rtl',
            lang: 'he',
            tag: params.tag,
            renotify: true,
          },
          fcmOptions: { link: params.targetUrl },
        },
      }))
    );
  } catch (err) {
    console.warn('[bookingPushHelper] Push send warning:', err);
  }
}

export async function sendPushToOwner(
  ownerId: string,
  params: { title: string; body: string; targetUrl: string; tag: string; type: string; spaceId?: string }
) {
  if (!ownerId) return;
  try {
    const ownerDoc = await adminDb.collection('users').doc(ownerId).get();
    const rawTokens: string[] = ownerDoc.exists ? ownerDoc.data()?.fcmTokens || [] : [];
    await sendTokensPush(rawTokens, params);
  } catch (err) {
    console.warn('[bookingPushHelper] sendPushToOwner error:', err);
  }
}

export async function sendPushToClientByPhone(
  clientPhone: string,
  params: { title: string; body: string; targetUrl: string; tag: string; type: string; spaceId?: string }
) {
  const norm = normalizePhone(clientPhone);
  if (!norm || norm.length < 9) return;
  try {
    const intl = norm.startsWith('0') ? `+972${norm.slice(1)}` : norm;
    const candidates = Array.from(new Set([norm, intl]));
    const allTokens: string[] = [];

    for (const field of ['phone', 'phoneNumber']) {
      for (const val of candidates) {
        const snap = await adminDb.collection('users').where(field, '==', val).limit(3).get();
        snap.forEach((d) => {
          const toks = d.data()?.fcmTokens;
          if (Array.isArray(toks)) allTokens.push(...toks);
        });
      }
    }

    await sendTokensPush(allTokens, params);
  } catch (err) {
    console.warn('[bookingPushHelper] sendPushToClientByPhone error:', err);
  }
}
