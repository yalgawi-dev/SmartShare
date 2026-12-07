const { onSchedule } = require("firebase-functions/v2/scheduler");

let adminSdk = null;
function getAdmin() {
  if (!adminSdk) {
    adminSdk = require("firebase-admin");
  }
  if (!adminSdk.apps.length) {
    adminSdk.initializeApp();
  }
  return adminSdk;
}

const PROD_ORIGIN = "https://smart-share-tvwn-delta.vercel.app";
const CALENDAR_ICON_URL = `${PROD_ORIGIN}/icons/calendar-192x192.png`;

/** Returns current Israel wall-clock components { ymd, minutesOfDay, nowEpochMin } */
function getIsraelClockNow() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = get("hour") === 24 ? 0 : get("hour");
  const minute = get("minute");

  const ymd = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  // Tomorrow in Israel calendar (safe UTC noon addition)
  const tomorrowDt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0) + 86400000);
  const tomorrowYmd = tomorrowDt.toISOString().slice(0, 10);

  // Use UTC-normalized wall-clock minutes so diffs between Israel YMD+HH:mm and Israel now are exact!
  const nowWallMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  return { ymd, tomorrowYmd, nowWallMs };
}

function parseEventWallMs(dateStr, timeStr) {
  if (!dateStr || !timeStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{1,2}:\d{2}$/.test(timeStr)) {
    return null;
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  return Date.UTC(y, m - 1, d, hh, mm, 0);
}

async function sendFcmToUserIds(db, messaging, userIds, title, body, url, tag) {
  const uniqueUids = Array.from(new Set((userIds || []).filter((u) => typeof u === "string" && u.trim().length > 0)));
  if (uniqueUids.length === 0) return 0;

  const userSnaps = await Promise.all(uniqueUids.map((uid) => db.collection("users").doc(uid).get()));
  const messages = [];
  const seenTokens = new Set();

  for (const snap of userSnaps) {
    if (!snap.exists) continue;
    const tokens = Array.isArray(snap.data()?.fcmTokens) ? snap.data().fcmTokens : [];
    for (const token of tokens) {
      if (typeof token !== "string" || !token.trim() || seenTokens.has(token)) continue;
      seenTokens.add(token);
      messages.push({
        token,
        notification: {
          title,
          body,
          imageUrl: CALENDAR_ICON_URL,
        },
        data: {
          url,
          tag,
          icon: CALENDAR_ICON_URL,
        },
        webpush: {
          headers: { Urgency: "high" },
          fcmOptions: { link: url },
          notification: {
            title,
            body,
            icon: CALENDAR_ICON_URL,
            badge: CALENDAR_ICON_URL,
            tag,
            renotify: true,
          },
        },
      });
    }
  }

  if (messages.length === 0) return 0;
  const resp = await messaging.sendEach(messages);
  return resp.successCount || 0;
}

/**
 * 24/7 Server-Side Calendar Reminder Cron (runs every 5 minutes in Asia/Jerusalem):
 * Fires real high-priority FCM Push Notifications with the Calendar Icon even when
 * the phone is locked and the browser/PWA app is completely closed!
 */
exports.calendarReminderCron = onSchedule(
  {
    schedule: "every 5 minutes",
    timeZone: "Asia/Jerusalem",
    region: "us-central1",
    memory: "256MiB",
    timeoutSeconds: 60,
  },
  async () => {
    const admin = getAdmin();
    const db = admin.firestore();
    const messaging = admin.messaging();
    const { ymd, tomorrowYmd, nowWallMs } = getIsraelClockNow();
    const datesToCheck = [ymd, tomorrowYmd];

    let totalSent = 0;

    const processEventDoc = async (evDoc, targetUserIds, spaceTitle, targetUrl) => {
      const ev = evDoc.data() || {};
      if (ev.deletedAt || ev.completed || ev.reminderSentAt) return;
      if (ev.reminderMinutesBefore === null) return;

      const eventWallMs = parseEventWallMs(ev.date, ev.time);
      if (eventWallMs === null) return;

      const minutesBefore = typeof ev.reminderMinutesBefore === "number" ? ev.reminderMinutesBefore : 30;
      const triggerWallMs = eventWallMs - minutesBefore * 60_000;

      // Fire if current Israel wall time is within [triggerAt, eventTime + 10 min]
      if (nowWallMs >= triggerWallMs && nowWallMs <= eventWallMs + 10 * 60_000) {
        const diffMin = Math.max(0, Math.round((eventWallMs - nowWallMs) / 60_000));
        const whenTxt = diffMin <= 1 ? "עכשיו!" : `בעוד ${diffMin} דק׳`;
        const personPart = ev.taggedPersonName ? ` • ${ev.taggedPersonName}` : "";
        const locPart = ev.location ? ` • 📍 ${ev.location}` : "";
        const title = `⏰ תזכורת יומן (${ev.time}): ${ev.title || "אירוע"}`;
        const body = `${whenTxt}${personPart}${locPart}${spaceTitle ? ` (${spaceTitle})` : ""}`;

        const sentCount = await sendFcmToUserIds(
          db,
          messaging,
          targetUserIds,
          title,
          body,
          targetUrl,
          `cal_cron_${evDoc.id}`
        );

        // Mark sent so it never double-fires on the next 5-minute tick
        await evDoc.ref.set(
          { reminderSentAt: new Date().toISOString() },
          { merge: true }
        );
        totalSent += sentCount;
      }
    };

    // 1. Space / Co-Parenting Calendar Events
    const spacesSnap = await db.collection("spaces").get();
    for (const spDoc of spacesSnap.docs) {
      const sp = spDoc.data() || {};
      if (sp.deletedAt) continue;
      const evSnap = await spDoc.ref
        .collection("smartCalendarEvents")
        .where("date", "in", datesToCheck)
        .get();
      if (evSnap.empty) continue;

      const targetIds = new Set();
      if (sp.creatorId) targetIds.add(sp.creatorId);
      if (Array.isArray(sp.members)) {
        for (const m of sp.members) {
          if (m?.userId && m.status !== "inactive") targetIds.add(m.userId);
        }
      }
      const targetUrl = `${PROD_ORIGIN}/space/${spDoc.id}?tab=smart_calendar`;
      for (const evDoc of evSnap.docs) {
        await processEventDoc(evDoc, Array.from(targetIds), sp.title || "יומן משותף", targetUrl);
      }
    }

    // 2. Standalone Calendar Layers
    const layersSnap = await db.collection("calendar_layers").get();
    for (const layDoc of layersSnap.docs) {
      const lay = layDoc.data() || {};
      const evSnap = await layDoc.ref
        .collection("events")
        .where("date", "in", datesToCheck)
        .get();
      if (evSnap.empty) continue;

      const targetIds = new Set();
      if (lay.ownerId) targetIds.add(lay.ownerId);
      if (Array.isArray(lay.memberIds)) {
        for (const uid of lay.memberIds) if (uid) targetIds.add(uid);
      }
      for (const evDoc of evSnap.docs) {
        await processEventDoc(evDoc, Array.from(targetIds), lay.title || "היומן שלי", `${PROD_ORIGIN}/calendar`);
      }
    }

    // 3. Personal Private Calendar Events
    const usersSnap = await db.collection("users").get();
    for (const uDoc of usersSnap.docs) {
      const evSnap = await uDoc.ref
        .collection("personalCalendarEvents")
        .where("date", "in", datesToCheck)
        .get();
      if (evSnap.empty) continue;

      for (const evDoc of evSnap.docs) {
        await processEventDoc(evDoc, [uDoc.id], "היומן האישי שלי", `${PROD_ORIGIN}/calendar`);
      }
    }

    console.log(`[calendarReminderCron] Checked ${ymd}/${tomorrowYmd}, sent ${totalSent} push notifications.`);
  }
);
