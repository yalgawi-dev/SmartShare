import { messaging } from '../lib/firebase';
import { getToken, onMessage } from 'firebase/messaging';
import { doc, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '../lib/firebase';

export const requestNotificationPermission = async (userId: string) => {
  try {
    if (!('Notification' in window)) {
      console.log('This browser does not support desktop notification');
      return false;
    }
    console.log('[FCM] requestNotificationPermission called for userId:', userId);
    const permission = await Notification.requestPermission();
    console.log('[FCM] Notification.permission:', permission);
    if (permission === 'granted') {
      const msg = await messaging();
      if (!msg) { console.error('[FCM] messaging() returned null'); return false; }
      
      const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || 'BLuKqBHM0BJVmFNMaKiPjdI3eGyjwQ0vzi-kMLS1UeyS6428AzvUk3P63UD3wMN1gTG0HUwLVS3MsWOsaiI622M';
      if (!vapidKey) {
        console.error('[FCM] VAPID key not found');
        return false;
      }

      const currentToken = await getToken(msg, { vapidKey });
      console.log('[FCM] getToken result:', currentToken ? currentToken.substring(0, 20) + '...' : 'NULL');
      
      if (currentToken) {
        // Save the token to Firestore
        const userRef = doc(db, 'users', userId);
        await updateDoc(userRef, {
          fcmTokens: arrayUnion(currentToken)
        });
        console.log('[FCM] Token saved to Firestore for userId:', userId);
        return true;
      } else {
        console.log('[FCM] No registration token available. Check VAPID key and SW registration.');
        return false;
      }
    } else {
      console.log('[FCM] Notification permission not granted.');
      return false;
    }
  } catch (error) {
    console.error('An error occurred while retrieving token. ', error);
    return false;
  }
};


export const triggerPushNotification = async (userIds: string[], title: string, body: string, data?: any) => {
  if (!userIds || userIds.length === 0) return;
  try {
    const res = await fetch('/api/send-notification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds, title, body, data })
    });
    const result = await res.json().catch(() => null);
    console.log('[FCM] push result', res.status, result, 'targets:', userIds);
  } catch (err) {
    console.error('Error triggering push notification', err);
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
  options?: { tag?: string; url?: string; icon?: string }
): Promise<boolean> => {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const resolvedIcon = options?.icon || '/myspace_logo.png';
  const notifOptions: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body,
    icon: resolvedIcon,
    badge: resolvedIcon,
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

