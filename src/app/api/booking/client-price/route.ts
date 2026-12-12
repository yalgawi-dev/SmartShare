import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { normalizeSlug, validateIsraeliPhone } from '@/utils/bookingSlots';
import type { BookingBusinessProfile } from '@/types/booking';

/**
 * POST /api/booking/client-price
 * Privacy-safe personal price lookup:
 * Given `{ slug, phone }`, returns ONLY `{ customPrices }` for THAT exact verified phone.
 * NEVER exposes client name, notes, email, or any other client's pricing!
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const slug = normalizeSlug(body?.slug || '');
    const rawPhone = String(body?.phone || '').trim();

    if (!slug || !rawPhone) {
      return NextResponse.json({ customPrices: {} });
    }

    const phoneCheck = validateIsraeliPhone(rawPhone);
    if (!phoneCheck.valid) {
      return NextResponse.json({ customPrices: {} });
    }

    const profileSnap = await adminDb.collection('booking_profiles').doc(slug).get();
    if (!profileSnap.exists) {
      return NextResponse.json({ customPrices: {} });
    }
    const profile = profileSnap.data() as BookingBusinessProfile;

    const clientDocId = `${profile.spaceId}_${phoneCheck.normalized}`;
    const clientSnap = await adminDb.collection('booking_clients').doc(clientDocId).get();
    if (!clientSnap.exists) {
      return NextResponse.json({ customPrices: {} });
    }

    const rawCustom = clientSnap.data()?.customPrices;
    const sanitized: Record<string, number> = {};
    if (rawCustom && typeof rawCustom === 'object') {
      for (const [srvId, val] of Object.entries(rawCustom)) {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 0) {
          sanitized[srvId] = Math.round(n);
        }
      }
    }

    return NextResponse.json({ customPrices: sanitized });
  } catch (err: any) {
    console.error('[api/booking/client-price POST] error:', err);
    return NextResponse.json({ customPrices: {} });
  }
}
