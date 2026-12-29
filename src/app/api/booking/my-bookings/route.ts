import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { sendPushToClientByPhone, sendPushToOwner } from '@/lib/bookingPushHelper';
import { formatHebrewDate, normalizePhone, validateIsraeliPhone } from '@/utils/bookingSlots';
import type { BookingAppointment, BookingBusinessProfile } from '@/types/booking';

const PROD_ORIGIN = 'https://smart-share-tvwn-delta.vercel.app';

export interface EnrichedClientAppointment extends BookingAppointment {
  businessName: string;
  businessLogoUrl?: string;
  businessAddress?: string;
  businessPhone?: string;
  businessWhatsapp?: string;
  businessCategory?: string;
  liveDelayMinutes?: number;
  cancellationHours?: number;
  showPricesPublicly?: boolean;
  isOwnerBooking?: boolean;
}

export interface ClientProviderSummary {
  slug: string;
  spaceId: string;
  ownerId?: string;
  businessName: string;
  logoUrl?: string;
  category?: string;
  address?: string;
  phone?: string;
  whatsapp?: string;
  totalBookings: number;
  nextBookingDate?: string;
  nextBookingTime?: string;
  roomItemCount?: number;
}

/**
 * Client Bookings Dashboard API (`/api/booking/my-bookings`)
 * - GET ?phone=... : Returns all appointments + unique providers for this verified client phone
 * - PATCH : Client self-cancellation of their own upcoming booking + Push notification to business owner
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawPhone = String(searchParams.get('phone') || '').trim();
    const includeOwnerId = String(searchParams.get('includeOwnerId') || '').trim();
    if (!rawPhone && !includeOwnerId) {
      return NextResponse.json({ appointments: [], providers: [] });
    }

    const phoneCheck = rawPhone ? validateIsraeliPhone(rawPhone) : { valid: false, normalized: '' };
    const norm = phoneCheck.valid ? phoneCheck.normalized : normalizePhone(rawPhone);

    const rawAppts: Array<BookingAppointment & { isOwnerBooking?: boolean }> = [];
    const seenIds = new Set<string>();

    if (norm && norm.length >= 9) {
      // Query both normalized (`0501234567`) and raw format if formatted with dashes
      const snap = await adminDb
        .collection('booking_appointments')
        .where('clientPhone', '==', norm)
        .get();

      snap.forEach((d) => {
        const data = d.data() as BookingAppointment;
        if (data.status !== 'blocked') {
          seenIds.add(d.id);
          rawAppts.push({ ...data, id: d.id });
        }
      });

      // Also match dashed Israeli format `050-1234567` for any legacy rows
      const dashed = norm.length === 10 ? `${norm.slice(0, 3)}-${norm.slice(3)}` : '';
      if (dashed && dashed !== norm) {
        const dashedSnap = await adminDb
          .collection('booking_appointments')
          .where('clientPhone', '==', dashed)
          .get();
        dashedSnap.forEach((d) => {
          if (seenIds.has(d.id)) return;
          const data = d.data() as BookingAppointment;
          if (data.status !== 'blocked') {
            seenIds.add(d.id);
            rawAppts.push({ ...data, id: d.id });
          }
        });
      }
    }

    // Optional: for Personal Calendar `💈 תורים` layer, also include appointments in the user's OWN business
    if (includeOwnerId) {
      const ownerSnap = await adminDb
        .collection('booking_appointments')
        .where('ownerId', '==', includeOwnerId)
        .get();
      ownerSnap.forEach((d) => {
        if (seenIds.has(d.id)) return;
        const data = d.data() as BookingAppointment;
        if (data.status !== 'blocked') {
          seenIds.add(d.id);
          rawAppts.push({ ...data, id: d.id, isOwnerBooking: true });
        }
      });
    }

    // Also discover any 1-on-1 Private Client Rooms opened for this client phone (even before first booking!)
    const roomCountBySpace: Record<string, number> = {};
    if (norm && norm.length >= 9) {
      try {
        const roomSnap = await adminDb
          .collection('booking_client_room_items')
          .where('clientPhone', '==', norm)
          .limit(60)
          .get();
        roomSnap.forEach((d) => {
          const sId = String(d.data()?.spaceId || '').trim();
          if (sId) roomCountBySpace[sId] = (roomCountBySpace[sId] || 0) + 1;
        });
      } catch {
        // non-fatal
      }
    }

    if (rawAppts.length === 0 && Object.keys(roomCountBySpace).length === 0) {
      return NextResponse.json({ appointments: [], providers: [] });
    }

    // Fetch business profiles for all referenced slugs
    const uniqueSlugs = Array.from(new Set(rawAppts.map((a) => a.slug).filter(Boolean)));
    const profileBySlug: Record<string, BookingBusinessProfile> = {};
    await Promise.all(
      uniqueSlugs.map(async (slug) => {
        try {
          const docSnap = await adminDb.collection('booking_profiles').doc(slug).get();
          if (docSnap.exists) {
            profileBySlug[slug] = docSnap.data() as BookingBusinessProfile;
          }
        } catch {
          // ignore
        }
      })
    );

    const nowMs = Date.now();
    const enriched: EnrichedClientAppointment[] = rawAppts.map((a) => {
      const p = profileBySlug[a.slug];
      const delayFresh =
        p &&
        p.liveDelayMinutes > 0 &&
        p.liveDelayUpdatedAt &&
        nowMs - p.liveDelayUpdatedAt < 6 * 60 * 60 * 1000;

      return {
        ...a,
        businessName: p?.businessName || a.slug || 'עסק',
        businessLogoUrl: p?.logoUrl || '',
        businessAddress: p?.address || '',
        businessPhone: p?.phone || '',
        businessWhatsapp: p?.whatsapp || p?.phone || '',
        businessCategory: p?.category || 'other',
        liveDelayMinutes: delayFresh ? p.liveDelayMinutes : 0,
        cancellationHours: p?.cancellationHours ?? 12,
        showPricesPublicly: p?.showPricesPublicly !== false,
      };
    });

    enriched.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

    // Build unique providers summary (`⭐ העסקים שלי`)
    const todayIso = new Date().toISOString().slice(0, 10);
    const providerMap: Record<string, ClientProviderSummary> = {};
    const seenSpaceIds = new Set<string>();
    for (const a of enriched) {
      const key = a.slug || a.spaceId;
      if (a.spaceId) seenSpaceIds.add(a.spaceId);
      if (!providerMap[key]) {
        providerMap[key] = {
          slug: a.slug,
          spaceId: a.spaceId,
          ownerId: profileBySlug[a.slug]?.ownerId || a.ownerId || '',
          businessName: a.businessName,
          logoUrl: a.businessLogoUrl,
          category: a.businessCategory,
          address: a.businessAddress,
          phone: a.businessPhone,
          whatsapp: a.businessWhatsapp,
          totalBookings: 0,
          roomItemCount: roomCountBySpace[a.spaceId] || 0,
        };
      }
      if (a.status !== 'cancelled') {
        providerMap[key].totalBookings += 1;
        if (a.date >= todayIso && !providerMap[key].nextBookingDate) {
          providerMap[key].nextBookingDate = a.date;
          providerMap[key].nextBookingTime = a.startTime;
        }
      }
    }

    // Add providers that only have a 1-on-1 Private Room (no bookings yet)
    const missingRoomSpaceIds = Object.keys(roomCountBySpace).filter((sId) => !seenSpaceIds.has(sId));
    if (missingRoomSpaceIds.length > 0) {
      await Promise.all(
        missingRoomSpaceIds.map(async (sId) => {
          try {
            const pSnap = await adminDb
              .collection('booking_profiles')
              .where('spaceId', '==', sId)
              .limit(1)
              .get();
            if (!pSnap.empty) {
              const p = pSnap.docs[0].data() as BookingBusinessProfile;
              const key = p.slug || sId;
              if (!providerMap[key]) {
                providerMap[key] = {
                  slug: p.slug,
                  spaceId: sId,
                  ownerId: p.ownerId || '',
                  businessName: p.businessName || 'עסק',
                  logoUrl: p.logoUrl || '',
                  category: p.category || 'other',
                  address: p.address || '',
                  phone: p.phone || '',
                  whatsapp: p.whatsapp || p.phone || '',
                  totalBookings: 0,
                  roomItemCount: roomCountBySpace[sId] || 0,
                };
              }
            }
          } catch {
            // ignore
          }
        })
      );
    }

    return NextResponse.json({
      appointments: enriched,
      providers: Object.values(providerMap),
    });
  } catch (err: any) {
    console.error('[api/booking/my-bookings GET] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to load bookings' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    const rawPhone = String(body?.phone || '').trim();
    const ownerId = String(body?.ownerId || '').trim();
    const action = String(body?.action || '').trim();
    const actorNameInput = String(body?.actorName || '').trim();
    const reasonInput = String(body?.cancelReason || '').trim().slice(0, 240);

    if (!id || (!rawPhone && !ownerId) || (action !== 'cancel' && action !== 'acknowledge_cancellation')) {
      return NextResponse.json({ error: 'Invalid cancellation request' }, { status: 400 });
    }

    const phoneCheck = rawPhone ? validateIsraeliPhone(rawPhone) : { valid: false, normalized: '' };
    const norm = phoneCheck.valid ? phoneCheck.normalized : normalizePhone(rawPhone);

    const ref = adminDb.collection('booking_appointments').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'התור לא נמצא' }, { status: 404 });
    }

    const appt = snap.data() as BookingAppointment;
    const isClientMatch = Boolean(norm && normalizePhone(appt.clientPhone) === norm);
    const isOwnerMatch = Boolean(ownerId && appt.ownerId === ownerId);
    if (!isClientMatch && !isOwnerMatch) {
      return NextResponse.json({ error: 'אין הרשאה לבצע פעולה על תור זה' }, { status: 403 });
    }

    const actorRole: 'owner' | 'client' = isOwnerMatch && !isClientMatch ? 'owner' : 'client';
    const now = Date.now();

    if (action === 'acknowledge_cancellation') {
      const ackName = actorNameInput || (actorRole === 'owner' ? 'בעל העסק' : appt.clientName || 'הלקוח');
      const ackObj = {
        acknowledgedBy: actorRole,
        acknowledgedByName: ackName,
        acknowledgedAt: now,
      };
      await ref.update({
        cancellationAck: ackObj,
        updatedAt: now,
      });

      // Reverse Push back to the cancelling party so they have 100% certainty the other side saw it!
      if (actorRole === 'client' && appt.ownerId) {
        await sendPushToOwner(appt.ownerId, {
          title: `✅ ${ackName} אישר/ה את ביטול התור`,
          body: `ראיתי שהתור (${appt.serviceName}) ב-${formatHebrewDate(appt.date)} בשעה ${appt.startTime} בוטל.`,
          targetUrl: `${PROD_ORIGIN}/space/${appt.spaceId}`,
          tag: `booking_cancel_ack_${id}`,
          type: 'booking_cancel_ack',
          spaceId: appt.spaceId,
        });
      } else if (actorRole === 'owner' && appt.clientPhone) {
        await sendPushToClientByPhone(appt.clientPhone, {
          title: `✅ ביטול התור אושר ע״י העסק`,
          body: `${ackName} אישר/ה שראה את ביטול התור ב-${formatHebrewDate(appt.date)} בשעה ${appt.startTime}.`,
          targetUrl: `${PROD_ORIGIN}/my-bookings`,
          tag: `booking_cancel_ack_${id}`,
          type: 'booking_cancel_ack',
          spaceId: appt.spaceId,
        });
      }

      return NextResponse.json({ ok: true, id, cancellationAck: ackObj });
    }

    // action === 'cancel'
    const cancelledByName = actorNameInput || (actorRole === 'owner' ? 'בעל העסק' : appt.clientName || 'הלקוח');
    const cancelReason = reasonInput || (actorRole === 'owner' ? 'בוטל ע״י בעל העסק' : 'בוטל ע״י הלקוח');

    await ref.update({
      status: 'cancelled',
      cancelReason,
      cancelledBy: actorRole,
      cancelledByName,
      cancelledAt: now,
      updatedAt: now,
    });

    // Notify the OTHER side with high-priority Push asking them to confirm they saw the cancellation
    if (actorRole === 'client' && appt.ownerId) {
      await sendPushToOwner(appt.ownerId, {
        title: `⚠️ ביטול תור ע״י ${appt.clientName} — נדרש אישור צפייה`,
        body: `${appt.clientName} ביטל את התור (${appt.serviceName}) ב-${formatHebrewDate(appt.date)} בשעה ${appt.startTime}. לחץ לאישור שראית.`,
        targetUrl: `${PROD_ORIGIN}/space/${appt.spaceId}`,
        tag: `booking_cancel_${id}`,
        type: 'booking_cancelled',
        spaceId: appt.spaceId,
      });
    } else if (actorRole === 'owner' && appt.clientPhone) {
      await sendPushToClientByPhone(appt.clientPhone, {
        title: `⚠️ התור שלך בוטל — לחץ לאישור שראית`,
        body: `${cancelledByName} ביטל את התור (${appt.serviceName}) ב-${formatHebrewDate(appt.date)} בשעה ${appt.startTime}. לחץ כדי לאשר שקיבלת את ההודעה.`,
        targetUrl: `${PROD_ORIGIN}/my-bookings`,
        tag: `booking_cancel_${id}`,
        type: 'booking_cancelled',
        spaceId: appt.spaceId,
      });
    }

    return NextResponse.json({ ok: true, id, status: 'cancelled', cancelledBy: actorRole, cancelledAt: now });
  } catch (err: any) {
    console.error('[api/booking/my-bookings PATCH] error:', err);
    return NextResponse.json({ error: err?.message || 'שגיאה בביטול התור' }, { status: 500 });
  }
}
