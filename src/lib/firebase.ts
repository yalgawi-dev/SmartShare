// Import the functions you need from the SDKs you need
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserPopupRedirectResolver,
} from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
} from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getDatabase, type Database } from "firebase/database";
import { getMessaging, isSupported } from "firebase/messaging";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'dummy',
  // Use the custom app domain as authDomain when available (required for redirect-based auth in modern browsers).
  // This works with the /__/auth/* reverse proxy configured in next.config.ts.
  authDomain: process.env.NEXT_PUBLIC_AUTH_DOMAIN || process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'dummy',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'dummy',
  databaseURL:
    process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ||
    'https://myspace-da215-default-rtdb.europe-west1.firebasedatabase.app',
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'dummy',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || 'dummy',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || 'dummy',
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID
};

// Initialize Firebase (avoid re-initializing in Next.js dev mode)
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];

// Explicit durable persistence chain:
// - On Apple iOS (iPhone/iPad Standalone PWA), WebKit has a well-known IndexedDB cold-resume bug
//   where `indexedDBLocalPersistence` stalls or drops the session when reopening from Home Screen!
//   Therefore on iOS we MUST prioritize synchronous `browserLocalPersistence` (localStorage) FIRST
//   so the user NEVER gets forced into repeated SMS OTP verification on every icon launch!
// - On Android/Desktop, keep `indexedDBLocalPersistence` first with `browserLocalPersistence` fallback.
export const auth = (() => {
  if (typeof window === 'undefined') {
    return getAuth(app);
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const persistenceOrder = isIOS
    ? [browserLocalPersistence, indexedDBLocalPersistence]
    : [indexedDBLocalPersistence, browserLocalPersistence];

  try {
    // Ask iOS/Browser for durable persistent storage so Home Screen PWA tokens are never evicted
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {});
    }
    return initializeAuth(app, {
      persistence: persistenceOrder,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
})();
// Set default language for SMS verification codes to Hebrew (BCP-47 'he') so Israeli cellular networks deliver them cleanly
if (typeof window !== 'undefined') {
  auth.languageCode = 'he';
}
// Fast in-memory Firestore cache + auto-detect long polling (prevents mobile WebChannel stalls
// WITHOUT the heavy IndexedDB cross-tab serialization jank of persistentMultipleTabManager on large space docs!)
export const db = (() => {
  try {
    if (typeof window !== 'undefined') {
      return initializeFirestore(app, {
        experimentalAutoDetectLongPolling: true,
      });
    }
    return getFirestore(app);
  } catch {
    return getFirestore(app);
  }
})();
export const storage = getStorage(app);

let cachedRtdb: Database | null = null;
/**
 * Lazy-initialized Firebase Realtime Database getter so RTDB WebSocket connections
 * are ONLY opened when a player actually enters a Live Multiplayer Adventure Room!
 */
export const getRealtimeDb = (): Database | null => {
  if (typeof window === 'undefined') return null;
  try {
    if (!cachedRtdb) {
      cachedRtdb = getDatabase(app);
    }
    return cachedRtdb;
  } catch (err) {
    console.warn('[Firebase] RTDB unavailable:', err);
    return null;
  }
};

import { GoogleAuthProvider } from "firebase/auth";
export const googleProvider = new GoogleAuthProvider();

import { ref, uploadString, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";
import {
  startGlobalUpload,
  updateGlobalUpload,
  finishGlobalUpload,
  failGlobalUpload,
} from "../utils/globalUploadTracker";

export const uploadBlobToStorage = async (
  blob: Blob,
  path: string,
  onProgress?: (percent: number) => void,
  displayName?: string
): Promise<string> => {
  const storageRef = ref(storage, path);
  const metadata = {
    contentType: blob.type || 'application/octet-stream',
    cacheControl: 'public, max-age=31536000, immutable'
  };

  const resolvedName =
    displayName ||
    (typeof File !== 'undefined' && blob instanceof File ? blob.name : undefined);
  const trackId =
    typeof window !== 'undefined'
      ? startGlobalUpload(path, blob.size || 0, resolvedName)
      : '';

  return new Promise((resolve, reject) => {
    const uploadTask = uploadBytesResumable(storageRef, blob, metadata);
    uploadTask.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const progress = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          if (trackId) updateGlobalUpload(trackId, snapshot.bytesTransferred, snapshot.totalBytes);
          if (onProgress) onProgress(progress);
        }
      },
      (error) => {
        console.error('uploadBytesResumable error:', error);
        if (trackId) failGlobalUpload(trackId);
        reject(error);
      },
      async () => {
        try {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          if (trackId) finishGlobalUpload(trackId);
          resolve(downloadURL);
        } catch (e) {
          if (trackId) failGlobalUpload(trackId);
          reject(e);
        }
      }
    );
  });
};

export const uploadImageToStorage = async (
  inputDataUrl: string,
  path: string,
  onProgress?: (percent: number) => void,
  displayName?: string
): Promise<string> => {
  if (inputDataUrl.startsWith('blob:')) {
    try {
      const res = await fetch(inputDataUrl);
      const blob = await res.blob();
      return await uploadBlobToStorage(blob, path, onProgress, displayName);
    } catch (blobErr) {
      console.warn("Failed uploading blob URL directly:", blobErr);
    }
  }

  if (!inputDataUrl.startsWith('data:image') && !inputDataUrl.startsWith('data:application/pdf') && !inputDataUrl.startsWith('data:')) {
    // If it's already a URL (e.g. from a previous upload or an external link), just return it
    return inputDataUrl;
  }

  // Storage policy: If target path explicitly requests retaining raw PDF (e.g. vault/ or documents/ with .pdf),
  // retain raw PDF; otherwise for image pipelines / expenses, convert to optimized WebP.
  let dataUrl = inputDataUrl;
  if (dataUrl.startsWith('data:application/pdf') && !path.endsWith('.pdf')) {
    const { convertPdfToOptimizedImage } = await import('../utils/imageOptimizer');
    dataUrl = await convertPdfToOptimizedImage(dataUrl, 1500, 0.85);
    path = path.replace(/\.pdf$/i, '.webp');
  }

  // If the dataUrl is webp but path ended with .jpg, adjust path to .webp for consistency
  let resolvedPath = path;
  if (dataUrl.startsWith('data:image/webp') && resolvedPath.endsWith('.jpg')) {
    resolvedPath = resolvedPath.replace(/\.jpg$/, '.webp');
  }

  const storageRef = ref(storage, resolvedPath);
  try {
    const isPdf = dataUrl.startsWith('data:application/pdf') || resolvedPath.endsWith('.pdf');
    const isWebp = dataUrl.startsWith('data:image/webp') || resolvedPath.endsWith('.webp');
    const isPng = dataUrl.startsWith('data:image/png') || resolvedPath.endsWith('.png');
    const isCad = /\.(dwg|dwfx|dwf|dxf)$/i.test(resolvedPath);
    const contentType = isCad
      ? 'application/octet-stream'
      : (isPdf ? 'application/pdf' : (isWebp ? 'image/webp' : (isPng ? 'image/png' : 'image/jpeg')));

    // High performance cloud caching: immutable for 1 year (0ms subsequent loads)
    const metadata = {
      contentType,
      cacheControl: 'public, max-age=31536000, immutable'
    };

    // Convert dataURL to pure binary Blob via native fetch (safe, streaming, zero-atob)
    try {
      const res = await fetch(dataUrl);
      const binaryBlob = await res.blob();
      return await uploadBlobToStorage(binaryBlob, resolvedPath, onProgress, displayName);
    } catch (blobConversionErr) {
      console.warn("fetch(dataUrl) blob conversion fallback to uploadBytesResumable/uploadString:", blobConversionErr);
      if (onProgress) {
        return await uploadBlobToStorage(new Blob([dataUrl], { type: contentType }), resolvedPath, onProgress, displayName);
      }
      const snapshot = await uploadString(storageRef, dataUrl, 'data_url', metadata);
      return await getDownloadURL(snapshot.ref);
    }
  } catch (error) {
    console.error("Error uploading image to Storage:", error);
    throw error;
  }
};

export default app;

export const messaging = async () => {
  if (typeof window !== 'undefined' && await isSupported()) {
    return getMessaging(app);
  }
  return null;
};


export const deleteImageFromStorage = async (url: string): Promise<void> => {
  if (!url || !url.startsWith('http')) return;
  try {
    const storageRef = ref(storage, url);
    await deleteObject(storageRef);
    console.log("Deleted physical file from Storage:", url);
  } catch (err) {
    console.error("Failed to delete physical file from Storage:", err);
  }
};
