import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { normalizeSlug, toLocalIsoDate } from '@/utils/bookingSlots';
import type { BookingBusinessProfile } from '@/types/booking';

/**
 * GET /api/booking/profile?slug=...  (Public safe view + occupied slots only — zero client PII!)
 * GET /api/booking/profile?spaceId=... (Owner management view)
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const slugParam = normalizeSlug(searchParams.get('slug') || '');
    const spaceIdParam = String(searchParams.get('spaceId') || '').trim();

    if (spaceIdParam) {
      const snap = await adminDb
        .collection('booking_profiles')
        .where('spaceId', '==', spaceIdParam)
        .limit(1)
        .get();
      if (snap.empty) {
        return NextResponse.json({ profile: null });
      }
      const profile = snap.docs[0].data() as BookingBusinessProfile;
      return NextResponse.json({ profile });
    }

    if (!slugParam) {
      return NextResponse.json({ error: 'Missing slug or spaceId' }, { status: 400 });
    }

    const docRef = adminDb.collection('booking_profiles').doc(slugParam);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      return NextResponse.json({ error: 'Business not found' }, { status: 404 });
    }

    const profile = docSnap.data() as BookingBusinessProfile;

    // Fetch ONLY non-cancelled upcoming occupied time ranges (ZERO client PII exposed publicly!)
    // Single-field query (`spaceId == ...`) + in-memory date filter avoids requiring a Firestore composite index!
    const todayIso = toLocalIsoDate(new Date());
    const apptSnap = await adminDb
      .collection('booking_appointments')
      .where('spaceId', '==', profile.spaceId)
      .get();

    const occupiedSlots: Array<{ date: string; startTime: string; endTime: string; kind: 'appointment' | 'blocked'; staffId?: string }> = [];
    apptSnap.forEach((d) => {
      const data = d.data();
      const apptDate = String(data?.date || '');
      if (data?.status !== 'cancelled' && apptDate >= todayIso) {
        occupiedSlots.push({
          date: apptDate,
          startTime: String(data.startTime || ''),
          endTime: String(data.endTime || ''),
          kind: data?.status === 'blocked' ? 'blocked' : 'appointment',
          ...(data?.staffId ? { staffId: String(data.staffId) } : {}),
        });
      }
    });

    // Clear stale live delay if older than 6 hours
    const delayFresh =
      profile.liveDelayMinutes > 0 &&
      profile.liveDelayUpdatedAt &&
      Date.now() - profile.liveDelayUpdatedAt < 6 * 60 * 60 * 1000;

    return NextResponse.json({
      profile: {
        ...profile,
        liveDelayMinutes: delayFresh ? profile.liveDelayMinutes : 0,
      },
      occupiedSlots,
    });
  } catch (err: any) {
    console.error('[api/booking/profile GET] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to load profile' }, { status: 500 });
  }
}

/**
 * POST /api/booking/profile — Upsert business profile (handles slug rename safely)
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const incoming = body?.profile as BookingBusinessProfile | undefined;
    const previousSlug = normalizeSlug(body?.previousSlug || '');

    if (!incoming || !incoming.spaceId || !incoming.ownerId) {
      return NextResponse.json({ error: 'Missing required profile fields' }, { status: 400 });
    }

    const cleanSlug = normalizeSlug(incoming.slug || `biz-${incoming.spaceId.slice(-6)}`);
    if (!cleanSlug || cleanSlug.length < 3) {
      return NextResponse.json({ error: 'כתובת הקישור חייבת להכיל לפחות 3 תווים באנגלית או מספרים' }, { status: 400 });
    }

    // Check slug collision against another space
    const existingRef = adminDb.collection('booking_profiles').doc(cleanSlug);
    const existingSnap = await existingRef.get();
    if (existingSnap.exists && existingSnap.data()?.spaceId !== incoming.spaceId) {
      return NextResponse.json({ error: 'כתובת הקישור הזו כבר תפוסה על ידי עסק אחר — נסה שם אחר' }, { status: 409 });
    }

    const payload: BookingBusinessProfile = {
      ...incoming,
      slug: cleanSlug,
      updatedAt: Date.now(),
    };

    await existingRef.set(payload, { merge: true });

    // Clean up old slug document if owner renamed their slug
    if (previousSlug && previousSlug !== cleanSlug) {
      const oldRef = adminDb.collection('booking_profiles').doc(previousSlug);
      const oldSnap = await oldRef.get();
      if (oldSnap.exists && oldSnap.data()?.spaceId === incoming.spaceId) {
        await oldRef.delete();
      }
    }

    return NextResponse.json({ ok: true, profile: payload });
  } catch (err: any) {
    console.error('[api/booking/profile POST] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to save profile' }, { status: 500 });
  }
}
