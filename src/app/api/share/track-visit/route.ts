import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb, adminMessaging } from '@/lib/firebaseAdmin';
import { resolveCleanCampaignSubject } from '@/utils/fileShareUtils';

const PROD_ORIGIN = 'https://smart-share-tvwn-delta.vercel.app';

/**
 * Server-side Admin SDK tracker for external public share links (`/s/[code]` & `/share/[token]`).
 *
 * Why server-side?
 * External guests (e.g. from Facebook In-App Browser) are unauthenticated (`request.auth == null`),
 * so Firestore rules properly block them from reading/updating `spaces/{spaceId}`.
 * Running this via Firebase Admin SDK keeps `spaces` 100% secure while guaranteeing:
 * 1. Accurate real-time click/view counts + guest registration synced to `spaces/{spaceId}.fileShareItems`
 * 2. Instant Push Notification to the Space creator & admins on both clicks and guest sign-ins!
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const token = String(body?.token || '').trim();
    const eventType = String(body?.eventType || 'click').trim() as 'click' | 'guest_register' | 'heartbeat';
    const sourceChannel = String(body?.sourceChannel || 'קישור ישיר').trim().slice(0, 40);
    const campaignCode = String(body?.campaignCode || '').trim().slice(0, 16);

    if (!token) {
      return NextResponse.json({ error: 'Missing token' }, { status: 400 });
    }

    const shareDocRef = adminDb.collection('shared_links').doc(token);
    const shareSnap = await shareDocRef.get();
    if (!shareSnap.exists) {
      return NextResponse.json({ error: 'Share link not found' }, { status: 404 });
    }

    const shareData = shareSnap.data() as Record<string, any>;
    const spaceId = String(shareData?.spaceId || '').trim();
    const itemId = String(shareData?.itemId || '').trim();
    const itemName = String(shareData?.name || shareData?.spaceTitle || 'קיר שיתוף').trim();
    const campaignSubject = resolveCleanCampaignSubject(shareData as any, campaignCode);
    const now = Date.now();

    // Helper: fetch space doc + collect owner/admin UIDs + find matching fileShareItem index (unifying __root_wall__ & wall_<spaceId>)
    const spaceDocRef = spaceId ? adminDb.collection('spaces').doc(spaceId) : null;
    const spaceSnap = spaceDocRef ? await spaceDocRef.get() : null;
    const spaceData = spaceSnap?.exists ? (spaceSnap.data() as Record<string, any>) : null;

    const ownerIds = new Set<string>();
    if (spaceData?.creatorId) ownerIds.add(String(spaceData.creatorId));
    if (Array.isArray(spaceData?.members)) {
      spaceData.members.forEach((m: any) => {
        if (m?.id && (m.role === 'creator' || m.role === 'admin')) ownerIds.add(String(m.id));
      });
    }

    const findMatchingWallItemIdx = (items: any[]): number => {
      if (!itemId) return -1;
      const isRootWall = itemId === '__root_wall__' || itemId === `wall_${spaceId}`;
      return items.findIndex((i) =>
        isRootWall ? i?.id === '__root_wall__' || i?.id === `wall_${spaceId}` : i?.id === itemId
      );
    };

    // Helper: send FCM push notification directly via adminMessaging
    const notifyOwners = async (title: string, msgBody: string) => {
      const targetUids = Array.from(ownerIds);
      if (targetUids.length === 0) return { sent: 0 };

      const userDocs = await Promise.all(
        targetUids.map((uid) => adminDb.collection('users').doc(uid).get())
      );

      const messages: any[] = [];
      const tokenToUid = new Map<string, string>();
      const targetUrl = spaceId ? `${PROD_ORIGIN}/space/${spaceId}` : `${PROD_ORIGIN}/`;
      const iconUrl = `${PROD_ORIGIN}/myspace_logo.png`;

      userDocs.forEach((uDoc) => {
        if (!uDoc.exists) return;
        const rawTokens: string[] = uDoc.data()?.fcmTokens || [];
        rawTokens.forEach((t) => {
          const cleanT = typeof t === 'string' ? t.trim() : '';
          if (cleanT && !tokenToUid.has(cleanT)) {
            tokenToUid.set(cleanT, uDoc.id);
            messages.push({
              token: cleanT,
              notification: { title, body: msgBody },
              data: {
                url: targetUrl,
                icon: iconUrl,
                spaceId,
                type: 'share_visit',
              },
              webpush: {
                headers: { Urgency: 'high', TTL: '86400' },
                notification: {
                  title,
                  body: msgBody,
                  icon: iconUrl,
                  badge: 'https://smart-share-tvwn-delta.vercel.app/icons/calendar-badge-96x96.png',
                  dir: 'rtl',
                  lang: 'he',
                  tag: `share_visit_${token}`,
                  renotify: true,
                },
                fcmOptions: { link: targetUrl },
              },
            });
          }
        });
      });

      if (messages.length === 0) return { sent: 0 };

      const response = await adminMessaging.sendEach(messages);
      const invalidByUser = new Map<string, string[]>();
      response.responses.forEach((res, idx) => {
        if (!res.success && res.error) {
          const code = res.error.code;
          if (
            code === 'messaging/invalid-registration-token' ||
            code === 'messaging/registration-token-not-registered'
          ) {
            const badToken = messages[idx].token;
            const uid = tokenToUid.get(badToken);
            if (uid) {
              if (!invalidByUser.has(uid)) invalidByUser.set(uid, []);
              invalidByUser.get(uid)!.push(badToken);
            }
          }
        }
      });

      for (const [uid, badTokens] of invalidByUser.entries()) {
        adminDb
          .collection('users')
          .doc(uid)
          .update({ fcmTokens: FieldValue.arrayRemove(...badTokens) })
          .catch(() => {});
      }

      return { sent: response.successCount };
    };

    // ─── EVENT 1: ANONYMOUS LINK CLICK (immediate click count + admin push alert!) ───
    if (eventType === 'click') {
      const lastClickNotifiedAt = Number(shareData?.lastClickNotifiedAt || 0);
      // 2-minute throttle on anonymous click push to avoid spam if same person refreshes
      const shouldPushClick = now - lastClickNotifiedAt > 2 * 60 * 1000;

      await shareDocRef.update({
        viewCount: FieldValue.increment(1),
        lastViewedAt: now,
        ...(shouldPushClick ? { lastClickNotifiedAt: now } : {}),
      });

      if (spaceDocRef && spaceData && Array.isArray(spaceData.fileShareItems)) {
        const items = [...spaceData.fileShareItems];
        const idx = findMatchingWallItemIdx(items);
        if (idx >= 0) {
          const it = items[idx];
          const shareLink = { ...(it.shareLink || {}) };
          shareLink.viewCount = (Number(shareLink.viewCount) || 0) + 1;
          shareLink.lastViewedAt = now;
          items[idx] = { ...it, shareLink };
          await spaceDocRef.update({ fileShareItems: items });
        }
      }

      let pushResult = { sent: 0 };
      if (shouldPushClick) {
        const subjPart = campaignSubject ? ` (${campaignSubject})` : '';
        pushResult = await notifyOwners(
          `👀 כניסה חדשה לקישור השיתוף — ${sourceChannel}`,
          `נפתח עכשיו: "${itemName}"${subjPart}`
        );
      }

      return NextResponse.json({ ok: true, eventType: 'click', pushSent: pushResult.sent });
    }

    // ─── EVENT 1.5: DWELL-TIME HEARTBEAT (Server-side Admin SDK -> never fails with PERMISSION_DENIED!) ───
    if (eventType === 'heartbeat') {
      const durationSeconds = Math.max(1, Math.min(600, Math.round(Number(body?.durationSeconds) || 0)));
      const guestRecipientId = String(body?.guestRecipientId || shareData?.recipientId || '').trim();

      const shareUpdate: Record<string, any> = {
        totalDurationSeconds: FieldValue.increment(durationSeconds),
        lastViewedAt: now,
      };

      if (guestRecipientId && Array.isArray(shareData.recipients)) {
        shareUpdate.recipients = shareData.recipients.map((r: any) =>
          r?.id === guestRecipientId
            ? {
                ...r,
                totalDurationSeconds: (Number(r.totalDurationSeconds) || 0) + durationSeconds,
                lastViewedAt: now,
              }
            : r
        );
      }
      await shareDocRef.update(shareUpdate);

      if (spaceDocRef && spaceData && Array.isArray(spaceData.fileShareItems)) {
        const items = [...spaceData.fileShareItems];
        const idx = findMatchingWallItemIdx(items);
        if (idx >= 0) {
          const it = items[idx];
          const shareLink = { ...(it.shareLink || {}) };
          if (guestRecipientId && Array.isArray(shareLink.recipients)) {
            shareLink.recipients = shareLink.recipients.map((r: any) =>
              r?.id === guestRecipientId || (!body?.guestRecipientId && r?.token === token)
                ? {
                    ...r,
                    totalDurationSeconds: (Number(r.totalDurationSeconds) || 0) + durationSeconds,
                    lastViewedAt: now,
                  }
                : r
            );
          } else {
            shareLink.totalDurationSeconds = (Number(shareLink.totalDurationSeconds) || 0) + durationSeconds;
          }
          items[idx] = { ...it, shareLink };
          await spaceDocRef.update({ fileShareItems: items });
        }
      }

      return NextResponse.json({ ok: true, eventType: 'heartbeat', durationSeconds });
    }

    // ─── EVENT 2: GUEST IDENTIFIED (Name + Phone + Profession -> sync Space + Push!) ───
    const cleanName = String(body?.guest?.name || '').trim().slice(0, 60);
    const cleanPhone = String(body?.guest?.phone || '').trim().slice(0, 24);
    const cleanProfession = String(body?.guest?.profession || campaignSubject || '').trim().slice(0, 48);
    const acceptedTermsAt = Number(body?.guest?.acceptedTermsAt || now);
    const phoneDigits = cleanPhone.replace(/\D/g, '');

    if (cleanName.length < 2 || phoneDigits.length < 7) {
      return NextResponse.json({ error: 'Invalid guest details' }, { status: 400 });
    }

    const existingList: any[] = Array.isArray(shareData.recipients) ? [...shareData.recipients] : [];
    const matchIdx = existingList.findIndex(
      (r) => r?.phone && String(r.phone).replace(/\D/g, '') === phoneDigits
    );
    const isFirstVisit = matchIdx < 0;
    let recipientId = '';

    if (matchIdx >= 0) {
      recipientId = existingList[matchIdx].id;
      existingList[matchIdx] = {
        ...existingList[matchIdx],
        recipientName: existingList[matchIdx].recipientName || cleanName,
        ...(cleanProfession ? { profession: cleanProfession } : {}),
        acceptedTermsAt,
        viewCount: (Number(existingList[matchIdx].viewCount) || 0) + 1,
        lastViewedAt: now,
        sourceChannel: existingList[matchIdx].sourceChannel || sourceChannel,
      };
    } else {
      recipientId = `pub_${phoneDigits}_${now.toString(36).slice(-4)}`;
      existingList.unshift({
        id: recipientId,
        recipientName: cleanName,
        ...(cleanProfession ? { profession: cleanProfession } : {}),
        acceptedTermsAt,
        role: 'general',
        phone: cleanPhone,
        token,
        enabled: true,
        createdAt: now,
        viewCount: 1,
        totalDurationSeconds: 0,
        lastViewedAt: now,
        origin: 'public_link',
        sourceChannel,
        chatChannelId: `guest_${recipientId}`,
      });
    }

    await shareDocRef.update({
      viewCount: FieldValue.increment(1),
      lastViewedAt: now,
      recipients: existingList,
    });

    if (spaceDocRef && spaceData && Array.isArray(spaceData.fileShareItems)) {
      const items = [...spaceData.fileShareItems];
      const idx = findMatchingWallItemIdx(items);
      if (idx >= 0) {
        const it = items[idx];
        const shareLink = { ...(it.shareLink || {}) };
        const spaceRecipients: any[] = Array.isArray(shareLink.recipients)
          ? [...shareLink.recipients]
          : [];
        const sMatchIdx = spaceRecipients.findIndex(
          (r) =>
            r?.id === recipientId ||
            (r?.phone && String(r.phone).replace(/\D/g, '') === phoneDigits)
        );
        if (sMatchIdx >= 0) {
          spaceRecipients[sMatchIdx] = {
            ...spaceRecipients[sMatchIdx],
            recipientName: spaceRecipients[sMatchIdx].recipientName || cleanName,
            ...(cleanProfession ? { profession: cleanProfession } : {}),
            acceptedTermsAt,
            viewCount: (Number(spaceRecipients[sMatchIdx].viewCount) || 0) + 1,
            lastViewedAt: now,
            sourceChannel: spaceRecipients[sMatchIdx].sourceChannel || sourceChannel,
          };
        } else {
          spaceRecipients.unshift({
            id: recipientId,
            recipientName: cleanName,
            ...(cleanProfession ? { profession: cleanProfession } : {}),
            acceptedTermsAt,
            role: 'general',
            phone: cleanPhone,
            token,
            enabled: true,
            createdAt: now,
            viewCount: 1,
            totalDurationSeconds: 0,
            lastViewedAt: now,
            origin: 'public_link',
            sourceChannel,
            chatChannelId: `guest_${recipientId}`,
          });
        }
        shareLink.recipients = spaceRecipients;
        shareLink.viewCount = (Number(shareLink.viewCount) || 0) + 1;
        shareLink.lastViewedAt = now;
        items[idx] = { ...it, shareLink };
        await spaceDocRef.update({ fileShareItems: items });
      }
    }

    // Send instant Push alert to Space creator & admins!
    const profPart = cleanProfession ? ` (${cleanProfession})` : '';
    const pushResult = await notifyOwners(
      isFirstVisit
        ? `🎉 ליד / אורח חדש מ-${sourceChannel}: ${cleanName}${profPart}`
        : `👀 אורח חזר לצפות: ${cleanName}${profPart}`,
      `צופה ב-"${itemName}" • 📱 ${cleanPhone}`
    );

    return NextResponse.json({
      ok: true,
      eventType: 'guest_register',
      recipientId,
      sourceChannel,
      isFirstVisit,
      pushSent: pushResult.sent,
    });
  } catch (err: any) {
    console.error('[/api/share/track-visit] Error:', err);
    return NextResponse.json({ error: err?.message || 'Internal error' }, { status: 500 });
  }
}
