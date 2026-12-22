import { NextResponse } from 'next/server';
import { adminDb, adminMessaging } from '@/lib/firebaseAdmin';

const PROD_ORIGIN = 'https://smart-share-tvwn-delta.vercel.app';

/**
 * Daily Automated Kids Motivation Push Cron (runs once daily at 15:30 UTC ≈ 17:30 Israel).
 * Reminds kids who haven't opened/acted today about their Daily Mystery Chest or Active Streak!
 */
export async function GET(request: Request) {
  try {
    // Optional Vercel CRON_SECRET guard if configured in env
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = request.headers.get('authorization');
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    if (!adminDb || !adminMessaging) {
      return NextResponse.json({ ok: false, reason: 'firebase_admin_unavailable' }, { status: 503 });
    }

    // Israel date YYYY-MM-DD
    const nowIl = new Date(
      new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' })
    );
    const todayIso = `${nowIl.getFullYear()}-${String(nowIl.getMonth() + 1).padStart(2, '0')}-${String(nowIl.getDate()).padStart(2, '0')}`;

    const layersSnap = await adminDb
      .collection('calendar_layers')
      .where('isKidsLayer', '==', true)
      .get();

    // Collect one best reminder per kid userId (never spam a kid twice!)
    const remindersByKid = new Map<
      string,
      { title: string; body: string; tag: string }
    >();

    for (const docSnap of layersSnap.docs) {
      const layer = docSnap.data() as any;
      const ownerId = layer.ownerId;
      const memberIds: string[] = Array.isArray(layer.memberIds) ? layer.memberIds : [];
      const progressMap = layer.kidsProgressByUser || {};

      for (const uid of memberIds) {
        if (!uid || uid === ownerId || String(uid).startsWith('guest_')) continue;
        if (remindersByKid.has(uid)) continue;

        const prog = progressMap[uid] || {};
        const actedToday = prog.lastActiveDate === todayIso && prog.lastChestDate === todayIso;
        if (actedToday) continue;

        const streak = Number(prog.streakDays || 0);
        const rewardTitle =
          (layer.kidsOverridesByUser?.[uid]?.rewardTitle || layer.kidsRewardTitle || 'הפרס שלך 🏆').trim();

        if (streak > 0 && prog.lastActiveDate !== todayIso) {
          remindersByKid.set(uid, {
            title: `🔥 הרצף שלך (${streak} ימים) מחכה!`,
            body: `דקה אחת של 3 שאלות או תיבת אוצר יומית ושמרת על הרצף בדרך ל־${rewardTitle}!`,
            tag: `kids-daily-streak-${todayIso}`,
          });
        } else if (prog.lastChestDate !== todayIso) {
          remindersByKid.set(uid, {
            title: '🎁 תיבת האוצר היומית שלך פתוחה!',
            body: `היכנס ליומן, פתח תיבת הפתעה וענה על אתגר יומי כדי לצבור ⭐ ל־${rewardTitle}!`,
            tag: `kids-daily-chest-${todayIso}`,
          });
        }
      }
    }

    if (remindersByKid.size === 0) {
      return NextResponse.json({ ok: true, sent: 0, checkedLayers: layersSnap.size });
    }

    const uids = Array.from(remindersByKid.keys());
    const userDocs = await Promise.all(
      uids.map((uid) => adminDb.collection('users').doc(uid).get())
    );

    const messages: any[] = [];
    const targetUrl = `${PROD_ORIGIN}/calendar`;
    const iconUrl = `${PROD_ORIGIN}/icons/calendar-192x192.png`;

    userDocs.forEach((uDoc) => {
      if (!uDoc.exists) return;
      const data = uDoc.data() as any;
      if (data?.pushOptOut) return;
      const reminder = remindersByKid.get(uDoc.id);
      if (!reminder) return;
      const tokens = Array.from(
        new Set(
          (Array.isArray(data?.fcmTokens) ? data.fcmTokens : []).filter(
            (t: any) => typeof t === 'string' && t.trim().length > 0
          )
        )
      ) as string[];

      tokens.forEach((token) => {
        messages.push({
          token,
          notification: { title: reminder.title, body: reminder.body },
          data: { url: targetUrl, tag: reminder.tag },
          webpush: {
            headers: { Urgency: 'high', TTL: '43200' },
            fcmOptions: { link: targetUrl },
            notification: {
              title: reminder.title,
              body: reminder.body,
              icon: iconUrl,
              badge: 'https://smart-share-tvwn-delta.vercel.app/icons/calendar-badge-96x96.png',
              dir: 'rtl',
              lang: 'he',
              vibrate: [240, 100, 240],
              requireInteraction: true,
              tag: reminder.tag,
              renotify: true,
            },
          },
        });
      });
    });

    if (messages.length === 0) {
      return NextResponse.json({ ok: true, sent: 0, eligibleKids: remindersByKid.size });
    }

    const res = await adminMessaging.sendEach(messages);
    return NextResponse.json({
      ok: true,
      sent: res.successCount,
      failed: res.failureCount,
      eligibleKids: remindersByKid.size,
    });
  } catch (err: any) {
    console.error('[kids-daily-reminder] error:', err);
    return NextResponse.json({ ok: false, error: err?.message || 'internal_error' }, { status: 500 });
  }
}
