import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { normalizePhone, validateIsraeliPhone } from '@/utils/bookingSlots';
import type { CrmClient } from '@/types/booking';

/**
 * Standalone ClientCrmEngine Backend API (reusable across Booking, Rentals, Contractors, Advisors).
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const spaceId = String(searchParams.get('spaceId') || '').trim();
    if (!spaceId) {
      return NextResponse.json({ error: 'Missing spaceId' }, { status: 400 });
    }

    const snap = await adminDb
      .collection('booking_clients')
      .where('spaceId', '==', spaceId)
      .get();

    const clients: CrmClient[] = [];
    snap.forEach((doc) => {
      clients.push({ ...(doc.data() as CrmClient), id: doc.id });
    });

    clients.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
    return NextResponse.json({ clients });
  } catch (err: any) {
    console.error('[api/booking/clients GET] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to load clients' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const spaceId = String(body?.spaceId || '').trim();
    const ownerId = String(body?.ownerId || '').trim();
    const name = String(body?.name || '').trim().slice(0, 80);
    const phone = String(body?.phone || '').trim().slice(0, 30);
    const email = String(body?.email || '').trim().slice(0, 100);
    const notes = String(body?.notes || '').trim().slice(0, 500);

    if (!spaceId || !name || !phone) {
      return NextResponse.json({ error: 'נא להזין שם וטלפון ללקוח' }, { status: 400 });
    }
    const phoneCheck = validateIsraeliPhone(phone);
    if (!phoneCheck.valid) {
      return NextResponse.json({ error: phoneCheck.error || 'מספר טלפון אינו תקין' }, { status: 400 });
    }

    const now = Date.now();
    const phoneKey = normalizePhone(phone) || `c_${now}`;
    const docId = `${spaceId}_${phoneKey}`;
    const ref = adminDb.collection('booking_clients').doc(docId);
    const prevSnap = await ref.get();

    const client: CrmClient = {
      id: docId,
      spaceId,
      ownerId: ownerId || prevSnap.data()?.ownerId || '',
      name,
      phone,
      ...(email ? { email } : {}),
      notes: notes || prevSnap.data()?.notes || '',
      tags: Array.isArray(prevSnap.data()?.tags) ? prevSnap.data()?.tags : [],
      totalVisits: Number(prevSnap.data()?.totalVisits) || 0,
      lastVisitDate: prevSnap.data()?.lastVisitDate || undefined,
      createdAt: prevSnap.data()?.createdAt || now,
      updatedAt: now,
    };

    await ref.set(client, { merge: true });
    return NextResponse.json({ ok: true, client });
  } catch (err: any) {
    console.error('[api/booking/clients POST] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to save client' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    const spaceId = String(body?.spaceId || '').trim();
    if (!id || !spaceId) {
      return NextResponse.json({ error: 'Missing id or spaceId' }, { status: 400 });
    }

    const ref = adminDb.collection('booking_clients').doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.spaceId !== spaceId) {
      return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    }

    const updates: Record<string, any> = { updatedAt: Date.now() };
    if (typeof body?.name === 'string' && body.name.trim()) updates.name = body.name.trim().slice(0, 80);
    if (typeof body?.notes === 'string') updates.notes = body.notes.trim().slice(0, 500);
    if (body?.customPrices && typeof body.customPrices === 'object') {
      const sanitized: Record<string, number> = {};
      for (const [srvId, val] of Object.entries(body.customPrices)) {
        if (val === '' || val === null || val === undefined) continue;
        const n = Number(val);
        if (Number.isFinite(n) && n >= 0) {
          sanitized[String(srvId)] = Math.round(n);
        }
      }
      updates.customPrices = sanitized;
    }

    await ref.update(updates);
    return NextResponse.json({ ok: true, id, updates });
  } catch (err: any) {
    console.error('[api/booking/clients PATCH] error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to update client' }, { status: 500 });
  }
}
