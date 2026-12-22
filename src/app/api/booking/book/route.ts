import { NextResponse } from 'next/server';
import { adminDb, adminMessaging } from '@/lib/firebaseAdmin';
import {
  minutesToTime,
  normalizePhone,
  normalizeSlug,
  timeToMinutes,
  formatHebrewDate,
  validateIsraeliPhone,
} from '@/utils/bookingSlots';
import type { BookingAppointment, BookingBusinessProfile } from '@/types/booking';

const PROD_ORIGIN = 'https://smart-share-tvwn-delta.vercel.app';

/**
 * POST /api/booking/book
 * Handles both public/embed customer bookings AND manual provider bookings.
 * Guarantees:
 * 1. Double-booking collision guard
 * 2. Automatic upsert into decoupled `booking_clients` CRM collection
 * 3. Instant FCM Push Notification to the business owner (for public/embed bookings)
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const slug = normalizeSlug(body?.slug || '');
    const serviceId = String(body?.serviceId || '').trim();
    const date = String(body?.date || '').trim();
    const startTime = String(body?.startTime || '').trim();
    const clientName = String(body?.clientName || '').trim().slice(0, 80);
    const clientPhone = String(body?.clientPhone || '').trim().slice(0, 30);
    const clientEmail = String(body?.clientEmail || '').trim().slice(0, 100);
    const notes = String(body?.notes || '').trim().slice(0, 300);
    const staffId = String(body?.staffId || '').trim().slice(0, 60);
    const staffName = String(body?.staffName || '').trim().slice(0, 60);
    const isBlock = Boolean(body?.isBlock);
    const customEndTime = String(body?.endTime || '').trim();
    const source = (body?.source === 'embed' || body?.source === 'manual' ? body.source : 'public_link') as
      | 'public_link'
      | 'embed'
      | 'manual';

    if (!slug || !date || !startTime || (!isBlock && (!clientName || !clientPhone))) {
      return NextResponse.json({ error: 'נא למלא את כל שדות החובה (שירות, תאריך, שעה, שם וטלפון)' }, { status: 400 });
    }

    if (!isBlock) {
      const phoneCheck = validateIsraeliPhone(clientPhone);
      if (!phoneCheck.valid) {
        return NextResponse.json({ error: phoneCheck.error || 'מספר טלפון אינו תקין' }, { status: 400 });
      }
    }

    const profileSnap = await adminDb.collection('booking_profiles').doc(slug).get();
    if (!profileSnap.exists) {
      return NextResponse.json({ error: 'העסק לא נמצא' }, { status: 404 });
    }
    const profile = profileSnap.data() as BookingBusinessProfile;

    const selectedService =
      (profile.services || []).find((s) => s.id === serviceId && s.active !== false) ||
      (profile.services || [])[0];
    if (!isBlock && !selectedService) {
      return NextResponse.json({ error: 'השירות המבוקש אינו זמין' }, { status: 400 });
    }

    const startMin = timeToMinutes(startTime);
    const endMin =
      isBlock && customEndTime && timeToMinutes(customEndTime) > startMin
        ? timeToMinutes(customEndTime)
        : startMin + (selectedService?.durationMinutes || 60);
    const endTime = minutesToTime(endMin);
    const buffer = isBlock ? 0 : Math.max(0, Number(profile.bufferMinutes) || 0);

    // 1. Collision guard: check existing non-cancelled appointments on that date
    const daySnap = await adminDb
      .collection('booking_appointments')
      .where('spaceId', '==', profile.spaceId)
      .where('date', '==', date)
      .get();

    let hasCollision = false;
    daySnap.forEach((doc) => {
      const a = doc.data();
      if (a?.status === 'cancelled') return;
      // Multi-staff parallel booking: if both appointments target DIFFERENT specific staff members, allow parallel slots!
      if (staffId && a?.staffId && a.staffId !== staffId && a?.status !== 'blocked') return;
      const aStart = timeToMinutes(a.startTime);
      const aEnd = timeToMinutes(a.endTime) + buffer;
      if (startMin < aEnd && endMin > aStart) {
        hasCollision = true;
      }
    });

    if (hasCollision) {
      return NextResponse.json(
        { error: 'השעה שנבחרה כבר נתפסה ממש עכשיו — אנא בחר שעה פנויה אחרת' },
        { status: 409 }
      );
    }

    const now = Date.now();
    const apptRef = adminDb.collection('booking_appointments').doc();
    const status = isBlock ? 'blocked' : source === 'manual' ? 'confirmed' : profile.requireApproval ? 'pending' : 'confirmed';

    // Resolve effective price (Personal client price overrides service default price!)
    const normalizedClientPhone = isBlock ? '' : validateIsraeliPhone(clientPhone).normalized || normalizePhone(clientPhone);
    let effectivePrice = isBlock ? 0 : Number(selectedService?.price) || 0;
    let existingClientSnap: FirebaseFirestore.DocumentSnapshot | null = null;
    const clientDocId = !isBlock ? `${profile.spaceId}_${normalizedClientPhone || `name_${now}`}` : '';
    const clientRef = !isBlock ? adminDb.collection('booking_clients').doc(clientDocId) : null;

    if (!isBlock && clientRef) {
      existingClientSnap = await clientRef.get();
      if (existingClientSnap.exists && selectedService) {
        const customPrices = existingClientSnap.data()?.customPrices as Record<string, number> | undefined;
        const personalPrice = customPrices?.[selectedService.id];
        if (typeof personalPrice === 'number' && Number.isFinite(personalPrice) && personalPrice >= 0) {
          effectivePrice = Math.round(personalPrice);
        }
      }
      // Allow explicit manual override by business owner if provided
      if (source === 'manual' && body?.overridePrice !== undefined && body?.overridePrice !== null && body?.overridePrice !== '') {
        const manualPrice = Number(body.overridePrice);
        if (Number.isFinite(manualPrice) && manualPrice >= 0) {
          effectivePrice = Math.round(manualPrice);
        }
      }
    }

    const appointment: BookingAppointment = {
      id: apptRef.id,
      spaceId: profile.spaceId,
      slug: profile.slug,
      ownerId: profile.ownerId,
      serviceId: isBlock ? 'block' : selectedService.id,
      serviceName: isBlock ? notes || 'זמן חסום / הפסקה' : selectedService.name,
      ...(staffId ? { staffId } : {}),
      ...(staffName ? { staffName } : {}),
      durationMinutes: Math.max(15, endMin - startMin),
      price: effectivePrice,
      date,
      startTime,
      endTime,
      status,
      clientName: isBlock ? notes || 'זמן חסום' : clientName,
      clientPhone: isBlock ? '' : normalizedClientPhone || clientPhone,
      ...(clientEmail ? { clientEmail } : {}),
      ...(notes ? { notes } : {}),
      source: isBlock ? 'manual' : source,
      createdAt: now,
      updatedAt: now,
    };

    await apptRef.set(appointment);

    // 2. Upsert into standalone ClientCrmEngine collection (`booking_clients`) — skip for internal time blocks
    if (!isBlock && clientRef) {
      if (existingClientSnap?.exists) {
        const prev = existingClientSnap.data() || {};
        await clientRef.set(
          {
            name: clientName || prev.name,
            phone: normalizedClientPhone || clientPhone,
            ...(clientEmail ? { email: clientEmail } : {}),
            totalVisits: (Number(prev.totalVisits) || 0) + 1,
            lastVisitDate: date,
            updatedAt: now,
          },
          { merge: true }
        );
      } else {
        await clientRef.set({
          id: clientDocId,
          spaceId: profile.spaceId,
          ownerId: profile.ownerId,
          name: clientName,
          phone: normalizedClientPhone || clientPhone,
          ...(clientEmail ? { email: clientEmail } : {}),
          notes: '',
          tags: [],
          totalVisits: 1,
          lastVisitDate: date,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    // 3. Real-time FCM Push Notification to business owner (non-blocking)
    if (!isBlock && source !== 'manual' && profile.ownerId) {
      try {
        const ownerDoc = await adminDb.collection('users').doc(profile.ownerId).get();
        const rawTokens: string[] = ownerDoc.exists ? ownerDoc.data()?.fcmTokens || [] : [];
        const uniqueTokens = Array.from(new Set(rawTokens.map((t) => String(t || '').trim()).filter(Boolean)));
        if (uniqueTokens.length > 0) {
          const title =
            status === 'pending'
              ? `⏳ בקשת תור חדשה — ${profile.businessName}`
              : `📅 תור חדש נקבע — ${profile.businessName}`;
          const msgBody = `${clientName} • ${selectedService.name} • ${formatHebrewDate(date)} בשעה ${startTime}`;
          const targetUrl = `${PROD_ORIGIN}/space/${profile.spaceId}`;
          const iconUrl = `${PROD_ORIGIN}/myspace_logo.png`;

          await adminMessaging.sendEach(
            uniqueTokens.map((token) => ({
              token,
              notification: { title, body: msgBody },
              data: { url: targetUrl, icon: iconUrl, spaceId: profile.spaceId, type: 'booking_new' },
              webpush: {
                headers: { Urgency: 'high', TTL: '86400' },
                notification: {
                  title,
                  body: msgBody,
                  icon: iconUrl,
                  badge: 'https://smart-share-tvwn-delta.vercel.app/icons/calendar-badge-96x96.png',
                  dir: 'rtl',
                  lang: 'he',
                  tag: `booking_${apptRef.id}`,
                  renotify: true,
                },
                fcmOptions: { link: targetUrl },
              },
            }))
          );
        }
      } catch (pushErr) {
        console.warn('[api/booking/book] non-fatal push error:', pushErr);
      }
    }

    return NextResponse.json({ ok: true, appointment });
  } catch (err: any) {
    console.error('[api/booking/book POST] error:', err);
    return NextResponse.json({ error: err?.message || 'שגיאה בקביעת התור' }, { status: 500 });
  }
}
