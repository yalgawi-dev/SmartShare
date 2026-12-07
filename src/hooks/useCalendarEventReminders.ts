'use client';

import { useEffect, useRef, useState } from 'react';
import { CalendarEventItem } from '@/types/calendar';
import { showSystemNotification, triggerPushNotification } from '@/utils/notifications';

const FIRED_REMINDERS_KEY = 'smartshare_fired_cal_reminders_v1';

export interface ActiveCalendarReminder {
  eventId: string;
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

function loadFiredMap(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(FIRED_REMINDERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function markReminderFired(key: string) {
  if (typeof window === 'undefined') return;
  try {
    const map = loadFiredMap();
    const now = Date.now();
    Object.keys(map).forEach((k) => {
      if (now - map[k] > 7 * 24 * 60 * 60 * 1000) delete map[k];
    });
    map[key] = now;
    localStorage.setItem(FIRED_REMINDERS_KEY, JSON.stringify(map));
  } catch {}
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
 * Checks upcoming timed events every 20s and triggers BOTH:
 * 1. Full-screen Apple StandBy-style Alarm Clock Overlay (`CalendarAlarmOverlay`)
 * 2. Real Device Push Notification via `triggerPushNotification` (FCM / Web Push)
 * Also supports Snooze (5/10 min) and 1-tap Preview/Test Alarm!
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
  const snoozeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (snoozeTimerRef.current) clearTimeout(snoozeTimerRef.current);
    };
  }, []);

  const firePush = (rem: ActiveCalendarReminder) => {
    const diffMin = Math.max(0, Math.round((rem.eventTimestampMs - Date.now()) / 60_000));
    const whenTxt = diffMin <= 1 ? 'עכשיו!' : `בעוד ${diffMin} דק׳`;
    const title = `⏰ תזכורת יומן (${rem.time}): ${rem.title}`;
    const body = `${whenTxt}${rem.personName ? ` • ${rem.personName}` : ''}${rem.location ? ` • 📍 ${rem.location}` : ''}${spaceTitle ? ` (${spaceTitle})` : ''}`;

    // 1. Immediate local ServiceWorker notification with real Calendar icon -> guaranteed in Android Notification Shade!
    void showSystemNotification(title, body, {
      tag: `cal_rem_${rem.eventId}`,
      icon: '/icons/calendar-192x192.png',
    });

    // 2. Server-side FCM Push -> delivers to all registered devices of this user with Calendar icon!
    if (currentUserId) {
      void triggerPushNotification([currentUserId], title, body, {
        tag: `cal_rem_${rem.eventId}`,
        icon: '/icons/calendar-192x192.png',
      });
    }
  };

  useEffect(() => {
    if (!events || events.length === 0) return;

    const checkReminders = () => {
      const now = Date.now();
      const fired = loadFiredMap();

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

        if (now >= triggerMs && now <= eventMs + 15 * 60_000 && !fired[firedKey]) {
          markReminderFired(firedKey);
          const meta = resolveMeta ? resolveMeta(ev) : {};
          const rem: ActiveCalendarReminder = {
            eventId: ev.id,
            title: ev.title,
            time: ev.time,
            date: ev.date,
            eventTimestampMs: eventMs,
            location: ev.location,
            driverName: meta.driverName,
            personName: meta.personName || ev.taggedPersonName,
            personAvatar: meta.personAvatar || ev.taggedPersonAvatar,
            minutesBefore,
          };
          setActiveReminder(rem);
          firePush(rem);
          break;
        }
      }
    };

    checkReminders();
    const interval = window.setInterval(checkReminders, 20_000);
    return () => window.clearInterval(interval);
  }, [events, currentUserId, spaceTitle]);

  const snoozeReminder = (minutes: number) => {
    if (!activeReminder) return;
    const saved = activeReminder;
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
    dismissReminder: () => setActiveReminder(null),
    snoozeReminder,
    triggerPreviewAlarm,
  };
}
