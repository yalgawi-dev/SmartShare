import { messaging } from '../lib/firebase';
import { getToken, onMessage } from 'firebase/messaging';
import { doc, setDoc, arrayUnion } from 'firebase/firestore';
import { db } from '../lib/firebase';

const withTimeout = <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);

export const requestNotificationPermission = async (userId?: string): Promise<boolean> => {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      console.log('This browser does not support desktop notification');
      return false;
    }

    // Call Notification.requestPermission() FIRST (before any other await) to preserve the user gesture!
    let permission: NotificationPermission | 'timeout' = Notification.permission;
    if (permission === 'default') {
      permission = await withTimeout<NotificationPermission | 'timeout'>(
        Notification.requestPermission(),
        10000,
        'timeout'
      );
    }

    console.log('[FCM] Notification.permission:', permission);
    if (permission !== 'granted') {
      return false;
    }

    // Permission is GRANTED — now attempt FCM token registration with strict timeouts so Samsung Internet never hangs
    try {
      const msg = await withTimeout(messaging(), 4000, null);
      if (!msg) {
        console.warn('[FCM] messaging() unavailable or timed out, but OS permission is granted');
        return true;
      }

      const vapidKey =
        process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ||
        'BLuKqBHM0BJVmFNMaKiPjdI3eGyjwQ0vzi-kMLS1UeyS6428AzvUk3P63UD3wMN1gTG0HUwLVS3MsWOsaiI622M';
      if (!vapidKey) return true;

      let swReg: ServiceWorkerRegistration | undefined;
      if ('serviceWorker' in navigator) {
        try {
          swReg =
            (await withTimeout<ServiceWorkerRegistration | undefined>(
              navigator.serviceWorker.register('/firebase-messaging-sw.js'),
              4000,
              undefined
            )) || undefined;
        } catch (swErr) {
          console.warn('[FCM] SW register warning:', swErr);
        }
      }

      const currentToken = await withTimeout<string | null>(
        getToken(msg, swReg ? { vapidKey, serviceWorkerRegistration: swReg } : { vapidKey }),
        12000,
        null
      );

      if (currentToken && userId) {
        const userRef = doc(db, 'users', userId);
        await withTimeout(
          setDoc(userRef, { fcmTokens: arrayUnion(currentToken), lastPushTokenAt: new Date().toISOString() }, { merge: true }),
          6000,
          undefined
        );
        console.log('[FCM] Token saved to Firestore for userId:', userId);
      }
    } catch (tokenErr) {
      console.warn('[FCM] Token registration failed after permission grant:', tokenErr);
    }

    return true;
  } catch (error) {
    console.error('An error occurred while requesting notification permission:', error);
    return typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted';
  }
};


export interface PushDeliveryResult {
  sent: number;
  failed?: number;
  message?: string;
}

import { authedFetch } from './authedFetch';

export const triggerPushNotification = async (
  userIds: string[],
  title: string,
  body: string,
  data?: any
): Promise<PushDeliveryResult> => {
  if (!userIds || userIds.length === 0) return { sent: 0, message: 'no_targets' };
  try {
    const res = await authedFetch('/api/send-notification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds, title, body, data })
    });
    const result = await res.json().catch(() => null);
    console.log('[FCM] push result', res.status, result, 'targets:', userIds);
    return {
      sent: Number(result?.sent ?? result?.successCount ?? 0),
      failed: Number(result?.failed ?? result?.failureCount ?? 0),
      message: result?.message,
    };
  } catch (err) {
    console.error('Error triggering push notification', err);
    return { sent: 0, message: 'network_error' };
  }
};

import { playNotificationChime } from './soundEffects';

/**
 * DRY System Notification Dispatcher (Android Chrome PWA + Desktop Compatible!):
 * On Android Chrome/PWA, `new Notification()` THROWS a TypeError (`Illegal constructor`).
 * Using `ServiceWorkerRegistration.showNotification()` guarantees the notification
 * appears in the Android Notification Shade with sound & vibration!
 */
export const showSystemNotification = async (
  title: string,
  body: string,
  options?: { tag?: string; url?: string; icon?: string; badge?: string }
): Promise<boolean> => {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const resolvedIcon = options?.icon || '/myspace_logo.png';
  // Android requires a transparent monochrome silhouette for `badge` (opaque icons render as a solid white square!)
  const resolvedBadge = options?.badge || '/icons/calendar-badge-96x96.png';
  const notifOptions: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body,
    icon: resolvedIcon,
    badge: resolvedBadge,
    vibrate: [240, 100, 240],
    requireInteraction: true,
    data: { url: options?.url || window.location.href },
    ...(options?.tag ? { tag: options.tag, renotify: true } : {}),
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, notifOptions);
        return true;
      }
    }
  } catch (err) {
    console.warn('[Notifications] SW showNotification failed, trying desktop fallback:', err);
  }

  try {
    new Notification(title, notifOptions);
    return true;
  } catch (err) {
    console.warn('[Notifications] Direct Notification constructor blocked:', err);
    return false;
  }
};

export const setupForegroundFCM = async () => {
  try {
    if (!('Notification' in window)) return;
    const msg = await messaging();
    if (!msg) return;
    onMessage(msg, (payload) => {
      // Play system-wide notification chime for all push alerts
      playNotificationChime();

      if (Notification.permission === 'granted' && payload.notification) {
        void showSystemNotification(
          payload.notification.title || 'התראה',
          payload.notification.body || '',
          { tag: payload.data?.tag, url: payload.data?.url, icon: payload.data?.icon }
        );
      }
    });
  } catch (err) {
    console.error('Foreground FCM setup failed', err);
  }
};

