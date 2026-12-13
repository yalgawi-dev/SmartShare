import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { sendPushToClientByPhone } from '@/lib/bookingPushHelper';
import { formatHebrewDate } from '@/utils/bookingSlots';
import type { AppointmentStatus, BookingAppointment } from '@/types/booking';

const PROD_ORIGIN = 'https://smart-share-tvwn-delta.vercel.app';

const ALLOWED_STATUSES: AppointmentStatus[] = ['confirmed', 'pending', 'cancelled', 'completed', 'no_show', 'blocked'];

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const spaceId = String(searchParams.get('spaceId') || '').trim();
    if (!spaceId) {
      return NextResponse.json({ error: 'Missing spaceId' }, { status: 400 });
    }

    const snap = await adminDb
      .collection('booking_appointments')
      .where('spaceId', '==', spaceId)
      .get();

    const appointments: BookingAppointment[] = [];
    snap.forEach((doc) => {
      appointments.push({ ...(doc.data() as BookingAppointment), id: doc.id });
    });

    // Sort chronologically (date asc, startTime asc)
    appointments.sort((a, b) => {
      const cmp = String(a.date || '').localeCompare(String(b.date || ''));
      if (cmp !== 0) return cmp;
      return String(a.startTime || '').localeCompare(String(b.startTime || ''));
    });

    return NextResponse.json({ appointments });
  } catch (err: any) {
    console.error('[api/booking/appointments GET] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to load appointments' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    const spaceId = String(body?.spaceId || '').trim();
    const status = body?.status as AppointmentStatus | undefined;

    if (!id || !spaceId) {
      return NextResponse.json({ error: 'Missing id or spaceId' }, { status: 400 });
    }

    const ref = adminDb.collection('booking_appointments').doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.spaceId !== spaceId) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });
    }

    const existingAppt = snap.data() as BookingAppointment;
    const now = Date.now();

    // Fair Cancellation Acknowledgment by business owner (for client-cancelled bookings)
    if (body?.action === 'acknowledge_cancellation') {
      const ackName = String(body?.actorName || '').trim() || 'בעל העסק';
      const ackObj = {
        acknowledgedBy: 'owner' as const,
        acknowledgedByName: ackName,
        acknowledgedAt: now,
      };
      await ref.update({ cancellationAck: ackObj, updatedAt: now });
      if (existingAppt.clientPhone) {
        await sendPushToClientByPhone(existingAppt.clientPhone, {
          title: `✅ ביטול התור אושר ע״י ${ackName}`,
          body: `${ackName} אישר/ה שראה את ביטול התור ב-${formatHebrewDate(existingAppt.date)} בשעה ${existingAppt.startTime}.`,
          targetUrl: `${PROD_ORIGIN}/my-bookings`,
          tag: `booking_cancel_ack_${id}`,
          type: 'booking_cancel_ack',
          spaceId,
        });
      }
      return NextResponse.json({ ok: true, id, cancellationAck: ackObj });
    }

    const updates: Record<string, any> = { updatedAt: now };
    if (status && ALLOWED_STATUSES.includes(status)) {
      updates.status = status;
      if (status === 'cancelled' && existingAppt.status !== 'cancelled') {
        updates.cancelledBy = 'owner';
        updates.cancelledByName = String(body?.actorName || '').trim() || 'בעל העסק';
        updates.cancelledAt = now;
      }
    }
    if (typeof body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date.trim())) {
      updates.date = body.date.trim();
    }
    if (typeof body?.startTime === 'string' && /^\d{2}:\d{2}$/.test(body.startTime.trim())) {
      updates.startTime = body.startTime.trim();
    }
    if (typeof body?.endTime === 'string' && /^\d{2}:\d{2}$/.test(body.endTime.trim())) {
      updates.endTime = body.endTime.trim();
    }
    if (typeof body?.serviceId === 'string' && body.serviceId.trim()) {
      updates.serviceId = body.serviceId.trim();
    }
    if (typeof body?.serviceName === 'string' && body.serviceName.trim()) {
      updates.serviceName = body.serviceName.trim().slice(0, 80);
    }
    if (typeof body?.durationMinutes === 'number' && body.durationMinutes >= 10) {
      updates.durationMinutes = body.durationMinutes;
    }
    if (typeof body?.price === 'number' && body.price >= 0) {
      updates.price = body.price;
    }
    if (typeof body?.notes === 'string') {
      updates.notes = body.notes.trim().slice(0, 300);
    }
    if (typeof body?.rescheduleReason === 'string') {
      updates.rescheduleReason = body.rescheduleReason.trim().slice(0, 300);
    }
    if (typeof body?.cancelReason === 'string') {
      updates.cancelReason = body.cancelReason.trim().slice(0, 300);
    }
    if (body?.paymentStatus === 'unpaid' || body?.paymentStatus === 'partial' || body?.paymentStatus === 'paid') {
      updates.paymentStatus = body.paymentStatus;
    }
    if (typeof body?.paidAmount === 'number' && body.paidAmount >= 0) {
      updates.paidAmount = body.paidAmount;
    }
    if (
      body?.paymentMethod === 'bit' ||
      body?.paymentMethod === 'paybox' ||
      body?.paymentMethod === 'cash' ||
      body?.paymentMethod === 'transfer' ||
      body?.paymentMethod === 'card'
    ) {
      updates.paymentMethod = body.paymentMethod;
    }

    await ref.update(updates);

    // If owner just cancelled a client appointment, push high-priority notice to client asking for confirmation
    if (status === 'cancelled' && existingAppt.status !== 'cancelled' && existingAppt.clientPhone) {
      const ownerLabel = String(updates.cancelledByName || 'בעל העסק');
      await sendPushToClientByPhone(existingAppt.clientPhone, {
        title: `⚠️ התור שלך בוטל — לחץ לאישור שראית`,
        body: `${ownerLabel} ביטל את התור (${existingAppt.serviceName}) ב-${formatHebrewDate(existingAppt.date)} בשעה ${existingAppt.startTime}. לחץ כדי לאשר שקיבלת את ההודעה.`,
        targetUrl: `${PROD_ORIGIN}/my-bookings`,
        tag: `booking_cancel_${id}`,
        type: 'booking_cancelled',
        spaceId,
      });
    }

    return NextResponse.json({ ok: true, id, updates });
  } catch (err: any) {
    console.error('[api/booking/appointments PATCH] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to update appointment' }, { status: 500 });
  }
}
