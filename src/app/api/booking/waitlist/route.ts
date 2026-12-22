import { NextResponse } from 'next/server';
import { adminDb, adminMessaging } from '@/lib/firebaseAdmin';
import { formatHebrewDate, normalizeSlug, validateIsraeliPhone } from '@/utils/bookingSlots';
import type { BookingBusinessProfile, BookingWaitlistEntry } from '@/types/booking';

const PROD_ORIGIN = 'https://smart-share-tvwn-delta.vercel.app';

const WINDOW_LABELS: Record<BookingWaitlistEntry['preferredWindow'], string> = {
  morning: 'בוקר',
  noon: 'צהריים',
  evening: 'אחה״צ / ערב',
  any: 'כל שעה פנויה',
};

/**
 * Waitlist API (`/api/booking/waitlist`)
 * - GET ?spaceId=... : Owner fetches active waitlist entries
 * - POST : Customer joins waitlist + instant Push Notification to owner
 * - PATCH : Owner marks entry as offered / booked / dismissed
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const spaceId = String(searchParams.get('spaceId') || '').trim();
    if (!spaceId) {
      return NextResponse.json({ error: 'Missing spaceId' }, { status: 400 });
    }

    const snap = await adminDb
      .collection('booking_waitlist')
      .where('spaceId', '==', spaceId)
      .get();

    const entries: BookingWaitlistEntry[] = [];
    snap.forEach((doc) => {
      const data = doc.data() as BookingWaitlistEntry;
      if (data.status === 'waiting' || data.status === 'offered') {
        entries.push({ ...data, id: doc.id });
      }
    });

    entries.sort((a, b) => a.preferredDate.localeCompare(b.preferredDate) || b.createdAt - a.createdAt);
    return NextResponse.json({ entries });
  } catch (err: any) {
    console.error('[api/booking/waitlist GET] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to load waitlist' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const slug = normalizeSlug(body?.slug || '');
    const serviceId = String(body?.serviceId || '').trim();
    const preferredDate = String(body?.preferredDate || '').trim();
    const preferredWindow = (['morning', 'noon', 'evening', 'any'].includes(body?.preferredWindow)
      ? body.preferredWindow
      : 'any') as BookingWaitlistEntry['preferredWindow'];
    const clientName = String(body?.clientName || '').trim().slice(0, 80);
    const clientPhone = String(body?.clientPhone || '').trim().slice(0, 30);
    const notes = String(body?.notes || '').trim().slice(0, 250);

    if (!slug || !preferredDate || !clientName || !clientPhone) {
      return NextResponse.json({ error: 'נא להזין שם, טלפון ותאריך מבוקש לרשימת ההמתנה.' }, { status: 400 });
    }

    const phoneCheck = validateIsraeliPhone(clientPhone);
    if (!phoneCheck.valid) {
      return NextResponse.json({ error: phoneCheck.error || 'מספר טלפון אינו תקין' }, { status: 400 });
    }

    const profileSnap = await adminDb.collection('booking_profiles').doc(slug).get();
    if (!profileSnap.exists) {
      return NextResponse.json({ error: 'העסק לא נמצא' }, { status: 404 });
    }
    const profile = profileSnap.data() as BookingBusinessProfile;
    const srv = (profile.services || []).find((s) => s.id === serviceId) || (profile.services || [])[0];

    const ref = adminDb.collection('booking_waitlist').doc();
    const entry: BookingWaitlistEntry = {
      id: ref.id,
      spaceId: profile.spaceId,
      slug: profile.slug,
      ownerId: profile.ownerId,
      serviceId: srv?.id || serviceId || 'general',
      serviceName: srv?.name || 'שירות',
      preferredDate,
      preferredWindow,
      clientName,
      clientPhone: phoneCheck.normalized,
      ...(notes ? { notes } : {}),
      status: 'waiting',
      createdAt: Date.now(),
    };

    await ref.set(entry);

    // Push notify owner (non-blocking)
    if (profile.ownerId) {
      try {
        const ownerDoc = await adminDb.collection('users').doc(profile.ownerId).get();
        const rawTokens: string[] = ownerDoc.exists ? ownerDoc.data()?.fcmTokens || [] : [];
        const uniqueTokens = Array.from(new Set(rawTokens.map((t) => String(t || '').trim()).filter(Boolean)));
        if (uniqueTokens.length > 0) {
          const title = `🔔 בקשת המתנה חדשה — ${profile.businessName}`;
          const msgBody = `${clientName} ממתין ל-${entry.serviceName} ב-${formatHebrewDate(preferredDate)} (${WINDOW_LABELS[preferredWindow]})`;
          const targetUrl = `${PROD_ORIGIN}/space/${profile.spaceId}`;
          const iconUrl = `${PROD_ORIGIN}/myspace_logo.png`;
          await adminMessaging.sendEach(
            uniqueTokens.map((token) => ({
              token,
              notification: { title, body: msgBody },
              data: { url: targetUrl, icon: iconUrl, spaceId: profile.spaceId, type: 'booking_waitlist' },
              webpush: {
                headers: { Urgency: 'high', TTL: '86400' },
                notification: {
                  title,
                  body: msgBody,
                  icon: iconUrl,
                  badge: 'https://smart-share-tvwn-delta.vercel.app/icons/calendar-badge-96x96.png',
                  dir: 'rtl',
                  lang: 'he',
                  tag: `waitlist_${ref.id}`,
                  renotify: true,
                },
                fcmOptions: { link: targetUrl },
              },
            }))
          );
        }
      } catch (pushErr) {
        console.warn('[api/booking/waitlist] non-fatal push error:', pushErr);
      }
    }

    return NextResponse.json({ ok: true, entry });
  } catch (err: any) {
    console.error('[api/booking/waitlist POST] error:', err);
    return NextResponse.json({ error: err?.message || 'שגיאה ברישום להמתנה' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    const spaceId = String(body?.spaceId || '').trim();
    const status = String(body?.status || '').trim();

    if (!id || !spaceId || !['waiting', 'offered', 'booked', 'dismissed'].includes(status)) {
      return NextResponse.json({ error: 'Invalid waitlist update' }, { status: 400 });
    }

    const ref = adminDb.collection('booking_waitlist').doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.spaceId !== spaceId) {
      return NextResponse.json({ error: 'Waitlist entry not found' }, { status: 404 });
    }

    await ref.update({ status });
    return NextResponse.json({ ok: true, id, status });
  } catch (err: any) {
    console.error('[api/booking/waitlist PATCH] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to update waitlist' }, { status: 500 });
  }
}
