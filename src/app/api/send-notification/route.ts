import { NextResponse } from 'next/server';
import { adminMessaging, adminDb } from '../../../lib/firebaseAdmin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAiRequest } from '../../../lib/aiRouteGuard';

const PROD_ORIGIN = 'https://smart-share-tvwn-delta.vercel.app';

function toAbsoluteHttpsUrl(url?: string | null): string {
  if (!url || typeof url !== 'string') return `${PROD_ORIGIN}/`;
  const trimmed = url.trim();
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/')) return `${PROD_ORIGIN}${trimmed}`;
  return `${PROD_ORIGIN}/${trimmed}`;
}

export async function POST(request: Request) {
  try {
    const guard = await verifyAiRequest(request, {
      bucket: 'push_notify',
      maxPerHour: 180,
      allowGuest: true,
      guestMaxPerHour: 25,
    });
    if (guard instanceof NextResponse) return guard;

    const { title, body, userId, userIds, data } = await request.json();

    const rawTargets: string[] = userIds || (userId ? [userId] : []);
    // Anti-spam ceiling: max 50 target users per single push request
    const targetUsers = Array.from(new Set(rawTargets.filter((u) => typeof u === 'string' && u.trim()))).slice(0, 50);

    if (targetUsers.length === 0 || !title || !body) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const iconUrl = toAbsoluteHttpsUrl(data?.icon || '/myspace_logo.png');
    const badgeUrl = toAbsoluteHttpsUrl(data?.badge || '/icons/calendar-badge-96x96.png');
    const targetLink = toAbsoluteHttpsUrl(data?.url || '/');

    // FCM data payload requires all values to be strings
    const stringData: Record<string, string> = {};
    if (data && typeof data === 'object') {
      for (const [k, v] of Object.entries(data)) {
        if (v !== undefined && v !== null) {
          stringData[k] = String(v);
        }
      }
    }
    stringData.url = targetLink;

    const allMessages: any[] = [];
    const tokenMap = new Map<string, { userId: string; token: string }>();
    const noTokenUserIds: string[] = [];

    const userDocs = await Promise.all(
      targetUsers.map((uid: string) => adminDb.collection('users').doc(uid).get())
    );

    userDocs.forEach((userDoc, idx) => {
      const uid = targetUsers[idx];
      if (!userDoc.exists) {
        noTokenUserIds.push(uid);
        return;
      }
      const userData = userDoc.data();
      const rawTokens: string[] = userData?.fcmTokens || [];
      const uniqueTokens = Array.from(
        new Set(rawTokens.filter((t) => typeof t === 'string' && t.trim().length > 0))
      );

      if (uniqueTokens.length === 0) {
        noTokenUserIds.push(userDoc.id);
        return;
      }

      uniqueTokens.forEach((token: string) => {
        if (!tokenMap.has(token)) {
          tokenMap.set(token, { userId: userDoc.id, token });
          allMessages.push({
            token,
            notification: {
              title: String(title),
              body: String(body),
            },
            data: stringData,
            webpush: {
              headers: {
                Urgency: 'high',
                TTL: '86400',
              },
              fcmOptions: {
                link: targetLink,
              },
              notification: {
                title: String(title),
                body: String(body),
                icon: iconUrl,
                badge: badgeUrl,
                dir: 'rtl',
                lang: 'he',
                vibrate: [240, 100, 240],
                requireInteraction: true,
                ...(stringData.tag ? { tag: stringData.tag, renotify: true } : {}),
              },
            },
          });
        }
      });
    });

    const writePushAuditLog = async (payload: Record<string, any>) => {
      try {
        await adminDb.collection('pushDeliveryLogs').add({
          createdAt: new Date().toISOString(),
          title: String(title).slice(0, 120),
          body: String(body).slice(0, 240),
          tag: stringData.tag || null,
          url: targetLink,
          targetUserIds: targetUsers,
          noTokenUserIds,
          ...payload,
        });
      } catch (logErr) {
        console.warn('Failed to write pushDeliveryLogs entry:', logErr);
      }
    };

    if (allMessages.length === 0) {
      await writePushAuditLog({
        status: 'no_devices',
        sentCount: 0,
        failedCount: 0,
        deliveredUserIds: [],
        failedUserIds: [],
        cleanedStaleTokensCount: 0,
        errorCodes: [],
      });
      return NextResponse.json({ success: true, sent: 0, message: 'Users have no registered devices' });
    }

    const response = await adminMessaging.sendEach(allMessages);

    const failedTokensByUser = new Map<string, string[]>();
    const deliveredUserSet = new Set<string>();
    const failedUserSet = new Set<string>();
    const errorCodes: string[] = [];

    response.responses.forEach((resp: any, idx: number) => {
      const msgToken = allMessages[idx].token;
      const uid = tokenMap.get(msgToken)?.userId;
      if (resp.success) {
        if (uid) deliveredUserSet.add(uid);
      } else {
        if (uid) failedUserSet.add(uid);
        const errCode = resp.error?.code || 'unknown';
        errorCodes.push(errCode);
        if (
          errCode === 'messaging/invalid-registration-token' ||
          errCode === 'messaging/registration-token-not-registered'
        ) {
          if (uid) {
            if (!failedTokensByUser.has(uid)) failedTokensByUser.set(uid, []);
            failedTokensByUser.get(uid)!.push(msgToken);
          }
        } else {
          console.error('FCM Send Error:', errCode, resp.error?.message);
        }
      }
    });

    let cleanedStaleTokensCount = 0;
    const cleanupPromises = Array.from(failedTokensByUser.entries()).map(([uid, tokens]) => {
      cleanedStaleTokensCount += tokens.length;
      return adminDb.collection('users').doc(uid).update({
        fcmTokens: FieldValue.arrayRemove(...tokens),
      });
    });
    await Promise.all(cleanupPromises);

    const uniqueErrorCodes = Array.from(new Set(errorCodes));
    await writePushAuditLog({
      status:
        response.successCount > 0
          ? response.failureCount > 0
            ? 'partial'
            : 'delivered'
          : 'failed',
      sentCount: response.successCount,
      failedCount: response.failureCount,
      deliveredUserIds: Array.from(deliveredUserSet),
      failedUserIds: Array.from(failedUserSet),
      cleanedStaleTokensCount,
      errorCodes: uniqueErrorCodes,
    });

    return NextResponse.json({
      success: true,
      sent: response.successCount,
      failed: response.failureCount,
      ...(uniqueErrorCodes.length > 0 ? { errorCodes: uniqueErrorCodes } : {}),
    });
  } catch (error: any) {
    console.error('Error sending push notification:', error);
    return NextResponse.json({ error: 'Internal Server Error', details: error.message }, { status: 500 });
  }
}
