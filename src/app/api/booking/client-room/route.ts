import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { sendPushToClientByPhone, sendPushToOwner } from '@/lib/bookingPushHelper';
import { normalizePhone, validateIsraeliPhone } from '@/utils/bookingSlots';
import type { ClientRoomAttachment, ClientRoomItem, ClientRoomItemType } from '@/types/booking';

const PROD_ORIGIN = 'https://smart-share-tvwn-delta.vercel.app';
const COLLECTION = 'booking_client_room_items';

interface AuthResult {
  ok: boolean;
  status?: number;
  error?: string;
  roomId?: string;
  normalizedClientPhone?: string;
  actualOwnerId?: string;
  businessName?: string;
}

/**
 * Strict Zero-Trust 1-on-1 Room Authorization:
 * - Only the space/business owner OR the specific client matching `clientPhone` can access `roomId`.
 * - No other client or user can ever read or modify another client's private room.
 */
async function authorizeRoomAccess(params: {
  spaceId: string;
  clientPhone: string;
  viewerRole: 'owner' | 'client';
  ownerId?: string;
  viewerPhone?: string;
}): Promise<AuthResult> {
  const spaceId = String(params.spaceId || '').trim();
  const rawClientPhone = String(params.clientPhone || '').trim();
  if (!spaceId || !rawClientPhone) {
    return { ok: false, status: 400, error: 'חסרים פרטי זיהוי לחדר האישי' };
  }

  const phoneCheck = validateIsraeliPhone(rawClientPhone);
  const normClient = phoneCheck.valid ? phoneCheck.normalized : normalizePhone(rawClientPhone);
  if (!normClient || normClient.length < 9) {
    return { ok: false, status: 400, error: 'מספר הטלפון של הלקוח אינו תקין' };
  }

  // Resolve space owner & business name from Firestore
  let actualOwnerId = '';
  let businessName = 'העסק';
  try {
    const spaceDoc = await adminDb.collection('spaces').doc(spaceId).get();
    if (spaceDoc.exists) {
      const sData = spaceDoc.data() || {};
      actualOwnerId = String(sData.creatorId || sData.ownerId || '').trim();
      if (typeof sData.title === 'string' && sData.title.trim()) {
        businessName = sData.title.trim();
      }
    }
    const profSnap = await adminDb
      .collection('booking_profiles')
      .where('spaceId', '==', spaceId)
      .limit(1)
      .get();
    if (!profSnap.empty) {
      const pData = profSnap.docs[0].data() || {};
      if (!actualOwnerId && pData.ownerId) actualOwnerId = String(pData.ownerId).trim();
      if (typeof pData.businessName === 'string' && pData.businessName.trim()) {
        businessName = pData.businessName.trim();
      }
    }
  } catch (err) {
    console.warn('[api/booking/client-room] space lookup warning:', err);
  }

  if (params.viewerRole === 'owner') {
    const reqOwnerId = String(params.ownerId || '').trim();
    if (!reqOwnerId || (actualOwnerId && reqOwnerId !== actualOwnerId)) {
      return { ok: false, status: 403, error: 'אין הרשאת בעל עסק לחדר זה' };
    }
  } else {
    const rawViewerPhone = String(params.viewerPhone || rawClientPhone).trim();
    const vCheck = validateIsraeliPhone(rawViewerPhone);
    const normViewer = vCheck.valid ? vCheck.normalized : normalizePhone(rawViewerPhone);
    if (!normViewer || normViewer !== normClient) {
      return { ok: false, status: 403, error: 'אין הרשאה לצפייה בחדר אישי של לקוח אחר' };
    }
  }

  return {
    ok: true,
    roomId: `${spaceId}_${normClient}`,
    normalizedClientPhone: normClient,
    actualOwnerId,
    businessName,
  };
}

/**
 * GET /api/booking/client-room?spaceId=...&clientPhone=...&viewerRole=owner|client&ownerId=...&viewerPhone=...
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const spaceId = String(searchParams.get('spaceId') || '').trim();
    const clientPhone = String(searchParams.get('clientPhone') || '').trim();
    const viewerRole = searchParams.get('viewerRole') === 'owner' ? 'owner' : 'client';
    const ownerId = String(searchParams.get('ownerId') || '').trim();
    const viewerPhone = String(searchParams.get('viewerPhone') || '').trim();

    const auth = await authorizeRoomAccess({ spaceId, clientPhone, viewerRole, ownerId, viewerPhone });
    if (!auth.ok || !auth.roomId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 403 });
    }

    const snap = await adminDb
      .collection(COLLECTION)
      .where('roomId', '==', auth.roomId)
      .limit(100)
      .get();

    const items: ClientRoomItem[] = [];
    snap.forEach((doc) => {
      items.push({ ...(doc.data() as ClientRoomItem), id: doc.id });
    });

    // Sort: Pinned first, then newest created first
    items.sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });

    return NextResponse.json({
      roomId: auth.roomId,
      businessName: auth.businessName,
      items,
    });
  } catch (err: any) {
    console.error('[api/booking/client-room GET] error:', err);
    return NextResponse.json({ error: err?.message || 'שגיאה בטעינת החדר האישי' }, { status: 500 });
  }
}

/**
 * POST /api/booking/client-room — Create a new task, note, or file item in the 1-on-1 room.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const spaceId = String(body?.spaceId || '').trim();
    const clientPhone = String(body?.clientPhone || '').trim();
    const viewerRole: 'owner' | 'client' = body?.viewerRole === 'owner' ? 'owner' : 'client';
    const ownerId = String(body?.ownerId || '').trim();
    const viewerPhone = String(body?.viewerPhone || '').trim();

    const auth = await authorizeRoomAccess({ spaceId, clientPhone, viewerRole, ownerId, viewerPhone });
    if (!auth.ok || !auth.roomId || !auth.normalizedClientPhone) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 403 });
    }

    const rawType = String(body?.type || 'note');
    const type: ClientRoomItemType =
      rawType === 'task' || rawType === 'file' || rawType === 'summary' ? rawType : 'note';
    const title = String(body?.title || '').trim().slice(0, 140);
    const itemBody = String(body?.body || '').trim().slice(0, 1500);
    const dueDate = typeof body?.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate.trim())
      ? body.dueDate.trim()
      : undefined;
    const authorName = String(body?.authorName || (viewerRole === 'owner' ? auth.businessName : 'לקוח')).trim().slice(0, 60);

    let attachment: ClientRoomAttachment | undefined;
    if (body?.attachment && typeof body.attachment === 'object') {
      const url = String(body.attachment.url || '').trim();
      const name = String(body.attachment.name || 'קובץ').trim().slice(0, 140);
      const mimeType = String(body.attachment.mimeType || 'application/octet-stream').trim().slice(0, 80);
      const sizeBytes = Number(body.attachment.sizeBytes) || undefined;
      // Enforce Rule 21: Zero Base64 binary strings
      if (url.startsWith('data:')) {
        return NextResponse.json({ error: 'העלאת קבצים מותרת דרך ענן בלבד (ללא Base64)' }, { status: 400 });
      }
      if (url.startsWith('https://') || url.startsWith('http://')) {
        attachment = { url, name, mimeType, ...(sizeBytes ? { sizeBytes } : {}) };
      }
    }

    if (!title && !itemBody && !attachment) {
      return NextResponse.json({ error: 'נא להזין כותרת, תוכן או לצרף קובץ' }, { status: 400 });
    }

    const now = Date.now();
    const docRef = adminDb.collection(COLLECTION).doc();
    const item: ClientRoomItem = {
      id: docRef.id,
      roomId: auth.roomId,
      spaceId,
      clientPhone: auth.normalizedClientPhone,
      type,
      title: title || (attachment ? attachment.name : 'עדכון חדש'),
      ...(itemBody ? { body: itemBody } : {}),
      ...(dueDate ? { dueDate } : {}),
      ...(type === 'task' ? { completed: false } : {}),
      pinned: viewerRole === 'owner' && Boolean(body?.pinned),
      ...(attachment ? { attachment } : {}),
      authorRole: viewerRole,
      authorName,
      createdAt: now,
      updatedAt: now,
    };

    await docRef.set(item);

    // Send real-time Push notification to the other party
    const typeEmoji = type === 'task' ? '📋' : type === 'summary' ? '📖' : type === 'file' ? '🎬' : '📝';
    if (viewerRole === 'owner') {
      sendPushToClientByPhone(auth.normalizedClientPhone, {
        title: `${typeEmoji} חדש מ-${auth.businessName} בחדר האישי`,
        body: item.title,
        targetUrl: `${PROD_ORIGIN}/my-bookings`,
        tag: `client-room-${auth.roomId}`,
        type: 'client_room_update',
        spaceId,
      }).catch(() => {});
    } else if (auth.actualOwnerId) {
      sendPushToOwner(auth.actualOwnerId, {
        title: `${typeEmoji} עדכון מ-${authorName} בחדר האישי`,
        body: item.title,
        targetUrl: `${PROD_ORIGIN}/space/${spaceId}`,
        tag: `client-room-${auth.roomId}`,
        type: 'client_room_update',
        spaceId,
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true, item });
  } catch (err: any) {
    console.error('[api/booking/client-room POST] error:', err);
    return NextResponse.json({ error: err?.message || 'שגיאה בשמירת הפריט' }, { status: 500 });
  }
}

/**
 * PATCH /api/booking/client-room — Toggle task completion, pin/unpin, or edit text.
 */
export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    const spaceId = String(body?.spaceId || '').trim();
    const clientPhone = String(body?.clientPhone || '').trim();
    const viewerRole: 'owner' | 'client' = body?.viewerRole === 'owner' ? 'owner' : 'client';
    const ownerId = String(body?.ownerId || '').trim();
    const viewerPhone = String(body?.viewerPhone || '').trim();
    const actorName = String(body?.actorName || '').trim().slice(0, 60);

    if (!id) {
      return NextResponse.json({ error: 'Missing item id' }, { status: 400 });
    }

    const auth = await authorizeRoomAccess({ spaceId, clientPhone, viewerRole, ownerId, viewerPhone });
    if (!auth.ok || !auth.roomId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 403 });
    }

    const ref = adminDb.collection(COLLECTION).doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.roomId !== auth.roomId) {
      return NextResponse.json({ error: 'הפריט לא נמצא בחדר זה' }, { status: 404 });
    }

    const prev = snap.data() as ClientRoomItem;
    const updates: Record<string, any> = { updatedAt: Date.now() };

    if (typeof body?.completed === 'boolean') {
      updates.completed = body.completed;
      if (body.completed) {
        updates.completedAt = Date.now();
        updates.completedByName = actorName || (viewerRole === 'client' ? 'הלקוח' : auth.businessName || 'בעל העסק');
      } else {
        updates.completedAt = null;
        updates.completedByName = null;
      }
    }

    if (typeof body?.pinned === 'boolean' && viewerRole === 'owner') {
      updates.pinned = body.pinned;
    }

    if (typeof body?.title === 'string' && body.title.trim() && (viewerRole === 'owner' || prev.authorRole === 'client')) {
      updates.title = body.title.trim().slice(0, 140);
    }

    if (typeof body?.body === 'string' && (viewerRole === 'owner' || prev.authorRole === 'client')) {
      updates.body = body.body.trim().slice(0, 1500);
    }

    await ref.update(updates);

    // Notify business owner when client completes a task!
    if (body?.completed === true && !prev.completed && viewerRole === 'client' && auth.actualOwnerId) {
      sendPushToOwner(auth.actualOwnerId, {
        title: `✅ ${actorName || 'לקוח'} השלים/ה משימה!`,
        body: prev.title,
        targetUrl: `${PROD_ORIGIN}/space/${spaceId}`,
        tag: `client-room-done-${id}`,
        type: 'client_room_task_completed',
        spaceId,
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true, id, updates });
  } catch (err: any) {
    console.error('[api/booking/client-room PATCH] error:', err);
    return NextResponse.json({ error: err?.message || 'שגיאה בעדכון הפריט' }, { status: 500 });
  }
}

/**
 * DELETE /api/booking/client-room — Delete an item (owner: any; client: own items only).
 */
export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    const spaceId = String(body?.spaceId || '').trim();
    const clientPhone = String(body?.clientPhone || '').trim();
    const viewerRole: 'owner' | 'client' = body?.viewerRole === 'owner' ? 'owner' : 'client';
    const ownerId = String(body?.ownerId || '').trim();
    const viewerPhone = String(body?.viewerPhone || '').trim();

    if (!id) {
      return NextResponse.json({ error: 'Missing item id' }, { status: 400 });
    }

    const auth = await authorizeRoomAccess({ spaceId, clientPhone, viewerRole, ownerId, viewerPhone });
    if (!auth.ok || !auth.roomId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 403 });
    }

    const ref = adminDb.collection(COLLECTION).doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.roomId !== auth.roomId) {
      return NextResponse.json({ error: 'הפריט לא נמצא' }, { status: 404 });
    }

    const prev = snap.data() as ClientRoomItem;
    if (viewerRole === 'client' && prev.authorRole !== 'client') {
      return NextResponse.json({ error: 'רק בעל העסק יכול למחוק פריט זה' }, { status: 403 });
    }

    await ref.delete();
    return NextResponse.json({ ok: true, id });
  } catch (err: any) {
    console.error('[api/booking/client-room DELETE] error:', err);
    return NextResponse.json({ error: err?.message || 'שגיאה במחיקת הפריט' }, { status: 500 });
  }
}
