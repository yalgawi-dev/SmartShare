'use client';

import { useEffect, useRef, useState } from 'react';
import { CalendarEventItem } from '@/types/calendar';
import { showSystemNotification, triggerPushNotification } from '@/utils/notifications';

const PUSH_SENT_KEY = 'smartshare_cal_rem_push_sent_v2';
const DISMISSED_KEY = 'smartshare_cal_rem_dismissed_v2';

export interface ActiveCalendarReminder {
  eventId: string;
  firedKey?: string;
  title: string;
  time: string;
  date: string;
  eventTimestampMs: number;
  location?: string;
  driverName?: string;
  personName?: string;
  personAvatar?: string;
  minutesBefore: number;
}

function loadStampMap(storageKey: string): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function markStamp(storageKey: string, key: string) {
  if (typeof window === 'undefined' || !key) return;
  try {
    const map = loadStampMap(storageKey);
    const now = Date.now();
    Object.keys(map).forEach((k) => {
      if (now - map[k] > 7 * 24 * 60 * 60 * 1000) delete map[k];
    });
    map[key] = now;
    localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function formatReminderLabel(minutes?: number | null): string {
  if (minutes === null) return 'ללא תזכורת';
  if (minutes === undefined) return '30 דק׳ לפני';
  if (minutes === 0) return 'בזמן האירוע';
  if (minutes < 60) return `${minutes} דק׳ לפני`;
  if (minutes === 60) return 'שעה לפני';
  if (minutes === 1440) return 'יום לפני';
  return `${Math.round(minutes / 60)} שעות לפני`;
}

/**
 * DRY Active Calendar Reminder Engine:
 * - Tracks `pushSent` SEPARATELY from `dismissed` so if a reminder triggers while the app is closed/minimized,
 *   the big StandBy `CalendarAlarmOverlay` STILL pops up immediately the moment the user opens the app or taps the notification!
 * - Deep-links OS notifications directly to `/calendar?alarmEventId=<id>` (never drops back to `/` home page!).
 * - Uses transparent monochrome `/icons/calendar-badge-96x96.png` for Android notification shade badge (zero white square!).
 */
export function useCalendarEventReminders(params: {
  events: CalendarEventItem[];
  currentUserId?: string;
  spaceTitle?: string;
  resolveMeta?: (ev: CalendarEventItem) => {
    personName?: string;
    personAvatar?: string;
    driverName?: string;
  };
}) {
  const { events, currentUserId, spaceTitle, resolveMeta } = params;
  const [activeReminder, setActiveReminder] = useState<ActiveCalendarReminder | null>(null);
  const activeReminderRef = useRef<ActiveCalendarReminder | null>(null);
  activeReminderRef.current = activeReminder;
  const snoozeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snoozedUntilMapRef = useRef<Record<string, number>>({});

  useEffect(() => {
    return () => {
      if (snoozeTimerRef.current) clearTimeout(snoozeTimerRef.current);
    };
  }, []);

  const buildAlarmUrl = (eventId: string): string => {
    if (typeof window === 'undefined') return `/calendar?alarmEventId=${encodeURIComponent(eventId)}`;
    return `${window.location.origin}/calendar?alarmEventId=${encodeURIComponent(eventId)}`;
  };

  const firePush = (rem: ActiveCalendarReminder) => {
    const diffMin = Math.max(0, Math.round((rem.eventTimestampMs - Date.now()) / 60_000));
    const whenTxt = diffMin <= 1 ? 'עכשיו!' : `בעוד ${diffMin} דק׳`;
    const title = `⏰ תזכורת יומן (${rem.time}): ${rem.title}`;
    const body = `${whenTxt}${rem.personName ? ` • ${rem.personName}` : ''}${rem.location ? ` • 📍 ${rem.location}` : ''}${spaceTitle ? ` (${spaceTitle})` : ''}`;
    const alarmUrl = buildAlarmUrl(rem.eventId);

    // 1. Immediate local ServiceWorker notification with transparent monochrome badge + deep-link URL!
    void showSystemNotification(title, body, {
      tag: `cal_rem_${rem.eventId}`,
      url: alarmUrl,
      icon: '/icons/calendar-192x192.png',
      badge: '/icons/calendar-badge-96x96.png',
    });

    // 2. Server-side FCM Push -> delivers to all registered devices with deep-link URL & transparent monochrome badge!
    if (currentUserId) {
      void triggerPushNotification([currentUserId], title, body, {
        tag: `cal_rem_${rem.eventId}`,
        url: alarmUrl,
        icon: '/icons/calendar-192x192.png',
        badge: '/icons/calendar-badge-96x96.png',
      });
    }
  };

  useEffect(() => {
    if (!events || events.length === 0) return;

    const buildReminderFromEvent = (ev: CalendarEventItem, eventMs: number, minutesBefore: number, firedKey: string): ActiveCalendarReminder => {
      const meta = resolveMeta ? resolveMeta(ev) : {};
      return {
        eventId: ev.id,
        firedKey,
        title: ev.title,
        time: ev.time || '00:00',
        date: ev.date,
        eventTimestampMs: eventMs,
        location: ev.location,
        driverName: meta.driverName,
        personName: meta.personName || ev.taggedPersonName,
        personAvatar: meta.personAvatar || ev.taggedPersonAvatar,
        minutesBefore,
      };
    };

    // Priority 0: Handle direct notification tap deep-link (`?alarmEventId=...`) immediately!
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const deepLinkEventId = urlParams.get('alarmEventId');
      if (deepLinkEventId) {
        const matched = events.find((e) => e.id === deepLinkEventId && !(e as any).deletedAt);
        if (matched && matched.date && matched.time && /^\d{1,2}:\d{2}$/.test(matched.time)) {
          const minutesBefore = matched.reminderMinutesBefore ?? 30;
          const [y, m, d] = matched.date.split('-').map(Number);
          const [hh, mm] = matched.time.split(':').map(Number);
          const eventMs = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0).getTime();
          const firedKey = `${matched.id}_${matched.date}_${matched.time}_${minutesBefore}`;
          if (!isNaN(eventMs)) {
            setActiveReminder(buildReminderFromEvent(matched, eventMs, minutesBefore, firedKey));
          }
          urlParams.delete('alarmEventId');
          const cleanSearch = urlParams.toString();
          const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
          window.history.replaceState({}, '', cleanUrl);
        }
      }
    }

    const checkReminders = () => {
      const now = Date.now();
      const pushSent = loadStampMap(PUSH_SENT_KEY);
      const dismissed = loadStampMap(DISMISSED_KEY);

      for (const ev of events) {
        if ((ev as any).deletedAt || ev.completed) continue;
        if (!ev.date || !ev.time || !/^\d{1,2}:\d{2}$/.test(ev.time)) continue;
        if (ev.reminderMinutesBefore === null) continue;

        const minutesBefore = ev.reminderMinutesBefore ?? 30;
        const [y, m, d] = ev.date.split('-').map(Number);
        const [hh, mm] = ev.time.split(':').map(Number);
        const eventMs = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0).getTime();
        if (isNaN(eventMs)) continue;

        const triggerMs = eventMs - minutesBefore * 60_000;
        const firedKey = `${ev.id}_${ev.date}_${ev.time}_${minutesBefore}`;

        if (now >= triggerMs && now <= eventMs + 15 * 60_000) {
          if (dismissed[firedKey]) continue;
          const snoozedUntil = snoozedUntilMapRef.current[firedKey] || 0;
          if (snoozedUntil > now) continue;

          const rem = buildReminderFromEvent(ev, eventMs, minutesBefore, firedKey);

          // 1. Send OS notification shade push ONCE per reminder
          if (!pushSent[firedKey]) {
            markStamp(PUSH_SENT_KEY, firedKey);
            firePush(rem);
          }

          // 2. ALWAYS surface the full-screen StandBy Alarm Overlay until explicitly dismissed by user!
          if (!activeReminderRef.current || activeReminderRef.current.eventId !== rem.eventId) {
            setActiveReminder(rem);
          }
          break;
        }
      }
    };

    checkReminders();
    const interval = window.setInterval(checkReminders, 15_000);
    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        checkReminders();
      }
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [events, currentUserId, spaceTitle]);

  const dismissReminder = () => {
    const cur = activeReminderRef.current;
    if (cur?.firedKey) {
      markStamp(DISMISSED_KEY, cur.firedKey);
    }
    setActiveReminder(null);
  };

  const snoozeReminder = (minutes: number) => {
    const saved = activeReminderRef.current;
    if (!saved) return;
    if (saved.firedKey) {
      snoozedUntilMapRef.current[saved.firedKey] = Date.now() + minutes * 60_000;
    }
    setActiveReminder(null);
    if (snoozeTimerRef.current) clearTimeout(snoozeTimerRef.current);
    snoozeTimerRef.current = setTimeout(() => {
      setActiveReminder(saved);
      firePush(saved);
    }, minutes * 60_000);
  };

  const triggerPreviewAlarm = (rem: ActiveCalendarReminder, sendPush = true) => {
    setActiveReminder(rem);
    if (sendPush) firePush(rem);
  };

  return {
    activeReminder,
    dismissReminder,
    snoozeReminder,
    triggerPreviewAlarm,
  };
}
