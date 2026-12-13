import { NextResponse } from 'next/server';
import { adminDb, adminMessaging } from '@/lib/firebaseAdmin';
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
  businessName: string;
  logoUrl?: string;
  category?: string;
  address?: string;
  phone?: string;
  whatsapp?: string;
  totalBookings: number;
  nextBookingDate?: string;
  nextBookingTime?: string;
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

    if (rawAppts.length === 0) {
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
    for (const a of enriched) {
      const key = a.slug || a.spaceId;
      if (!providerMap[key]) {
        providerMap[key] = {
          slug: a.slug,
          spaceId: a.spaceId,
          businessName: a.businessName,
          logoUrl: a.businessLogoUrl,
          category: a.businessCategory,
          address: a.businessAddress,
          phone: a.businessPhone,
          whatsapp: a.businessWhatsapp,
          totalBookings: 0,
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

    if (!id || (!rawPhone && !ownerId) || action !== 'cancel') {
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
      return NextResponse.json({ error: 'אין הרשאה לבטל תור זה' }, { status: 403 });
    }

    await ref.update({
      status: 'cancelled',
      cancelReason: isOwnerMatch && !isClientMatch ? 'בוטל ע״י בעל העסק' : 'בוטל ע״י הלקוח',
      updatedAt: Date.now(),
    });

    // Notify business owner via Push ONLY when cancelled by the client (not when owner cancelled it themselves)
    if (appt.ownerId && !isOwnerMatch) {
      try {
        const ownerDoc = await adminDb.collection('users').doc(appt.ownerId).get();
        const rawTokens: string[] = ownerDoc.exists ? ownerDoc.data()?.fcmTokens || [] : [];
        const uniqueTokens = Array.from(new Set(rawTokens.map((t) => String(t || '').trim()).filter(Boolean)));
        if (uniqueTokens.length > 0) {
          const title = `❌ ביטול תור ע״י לקוח`;
          const msgBody = `${appt.clientName} ביטל את התור (${appt.serviceName}) ב-${formatHebrewDate(appt.date)} בשעה ${appt.startTime}.`;
          const targetUrl = `${PROD_ORIGIN}/space/${appt.spaceId}`;
          const iconUrl = `${PROD_ORIGIN}/myspace_logo.png`;
          await adminMessaging.sendEach(
            uniqueTokens.map((token) => ({
              token,
              notification: { title, body: msgBody },
              data: { url: targetUrl, icon: iconUrl, spaceId: appt.spaceId, type: 'booking_cancelled' },
              webpush: {
                headers: { Urgency: 'high', TTL: '86400' },
                notification: {
                  title,
                  body: msgBody,
                  icon: iconUrl,
                  badge: iconUrl,
                  dir: 'rtl',
                  lang: 'he',
                  tag: `booking_cancel_${id}`,
                  renotify: true,
                },
                fcmOptions: { link: targetUrl },
              },
            }))
          );
        }
      } catch {
        // non-fatal
      }
    }

    return NextResponse.json({ ok: true, id, status: 'cancelled' });
  } catch (err: any) {
    console.error('[api/booking/my-bookings PATCH] error:', err);
    return NextResponse.json({ error: err?.message || 'שגיאה בביטול התור' }, { status: 500 });
  }
}
