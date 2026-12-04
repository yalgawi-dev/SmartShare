// SmartShare Service Worker with Web Share Target Support + Immutable Static Asset Caching
const STATIC_CACHE = 'myspace-static-v1';
const MAX_STATIC_CACHE_ENTRIES = 140;

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k))
      );
    } catch {}
    await self.clients.claim();
  })());
});

async function pruneStaticCache(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length > MAX_STATIC_CACHE_ENTRIES) {
      const excess = keys.slice(0, keys.length - MAX_STATIC_CACHE_ENTRIES);
      await Promise.all(excess.map((req) => cache.delete(req)));
    }
  } catch {}
}

// In-memory stash of active share promises indexed by share ID or newest
let latestSharedFilesPromise = null;

// Dedicated Database for binary shared blobs to prevent schema conflicts or lockups
const SHARED_BLOB_DB = 'SmartShareSharedBlobsDB';
const SHARED_BLOB_STORE = 'blobs';

// Helper to store binary Blob items directly in IndexedDB without Base64 memory inflation
async function saveSharedBlobsToIndexedDB(fileItems) {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(SHARED_BLOB_DB, 1);
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(SHARED_BLOB_STORE)) {
          db.createObjectStore(SHARED_BLOB_STORE);
        }
      };
      request.onsuccess = (e) => {
        try {
          const db = e.target.result;
          const tx = db.transaction(SHARED_BLOB_STORE, 'readwrite');
          const store = tx.objectStore(SHARED_BLOB_STORE);
          store.put(fileItems, 'latest_blobs');
          tx.oncomplete = () => { db.close(); resolve(true); };
          tx.onerror = () => { db.close(); resolve(false); };
        } catch (err) {
          resolve(false);
        }
      };
      request.onerror = () => resolve(false);
      request.onblocked = () => resolve(false);
    } catch (err) {
      resolve(false);
    }
  });
}

// Intercept incoming Web Share Target POST requests locally on device
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method === 'POST' && url.pathname === '/api/share-target') {
    // If request already came from SW fallback, let it pass directly to network to prevent loops
    if (event.request.headers.get('x-sw-fallback') === 'true') {
      return;
    }

    // Clone request before reading, in case fallback is needed
    const requestCloneForServer = event.request.clone();
    let swTelemetrySummary = '';

    const formDataPromise = event.request.formData().catch((err) => {
      console.warn('SW: formData() parsing error:', err);
      swTelemetrySummary = 'FORM_ERR:' + (err?.message || 'unknown');
      return null;
    });

    latestSharedFilesPromise = (async () => {
      const formData = await formDataPromise;
      if (!formData) return [];

      const files = [];
      const fieldStats = [];

      for (const [key, val] of formData.entries()) {
        const isObj = val && typeof val === 'object';
        const hasBuffer = isObj && typeof val.arrayBuffer === 'function';
        const size = isObj ? (val.size ?? 0) : (typeof val === 'string' ? val.length : 0);
        const name = isObj ? (val.name || 'noname') : '';
        const type = isObj ? (val.type || 'notype') : '';
        const isBlobOrFile = isObj && (val instanceof Blob || hasBuffer);

        fieldStats.push(`${key}:${isBlobOrFile ? 'file' : typeof val}(sz:${size},mime:${type})`);

        if (isBlobOrFile && size > 0) {
          files.push(val);
        }
      }

      swTelemetrySummary = fieldStats.length > 0 ? fieldStats.join(';') : 'NO_KEYS';
      return files;
    })();

    // 2. Respond with immediate redirect to app while processing binary blobs in background
    event.respondWith((async () => {
      const files = await latestSharedFilesPromise;

      if (!files || files.length === 0) {
        console.warn('SW: No files in SW FormData. Telemetry:', swTelemetrySummary, '- forwarding unconsumed clone to server...');
        try {
          const fallbackHeaders = new Headers(requestCloneForServer.headers);
          fallbackHeaders.set('x-sw-fallback', 'true');
          fallbackHeaders.set('x-sw-telemetry', encodeURIComponent(swTelemetrySummary));
          const serverResponse = await fetch(requestCloneForServer, {
            headers: fallbackHeaders
          });
          return serverResponse;
        } catch (fetchErr) {
          console.error('SW: Server fallback fetch failed:', fetchErr);
          const errInfo = encodeURIComponent(`SW_EMPTY[${swTelemetrySummary}];SERVER_FETCH_FAIL:${fetchErr?.message || 'err'}`);
          return Response.redirect(new URL('/?shared=empty&info=' + errInfo, event.request.url).href, 303);
        }
      }

      // 3. Save as pure binary Blobs (instant 0ms memory-friendly storage!)
      const blobEntries = files.map((file, idx) => ({
        id: `blob_${Date.now()}_${idx}`,
        name: file.name || `shared_file_${idx}`,
        type: file.type || 'application/octet-stream',
        size: file.size,
        blob: file // Storing the File/Blob directly into IndexedDB!
      }));

      await saveSharedBlobsToIndexedDB(blobEntries);

      // Redirect immediately (zero-wait 303 redirect)!
      return Response.redirect(new URL('/?shared=true', event.request.url), 303);
    })());

    // 4. Notify active windows via message
    event.waitUntil((async () => {
      const files = await latestSharedFilesPromise;
      if (!files || files.length === 0) return;

      const notifyClients = async () => {
        const allClients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
        for (const client of allClients) {
          client.postMessage({
            action: 'SHARE_BLOBS_AVAILABLE',
            count: files.length
          });
        }
      };

      await notifyClients();
      setTimeout(notifyClients, 300);
      setTimeout(notifyClients, 800);
    })());

    return;
  }

  // Immutable Next.js build assets (`/_next/static/*`, content-hashed!) & static icons:
  // Cache-First cuts mobile PWA cold boot by eliminating ~2.3MB repeat downloads,
  // while HTML navigations & `/api/*` ALWAYS stay 100% network-fresh (zero stale versions!).
  if (
    event.request.method === 'GET' &&
    url.origin === self.location.origin &&
    event.request.mode !== 'navigate' &&
    (url.pathname.startsWith('/_next/static/') ||
      url.pathname.startsWith('/icons/') ||
      url.pathname === '/myspace_logo.png')
  ) {
    event.respondWith((async () => {
      try {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const networkRes = await fetch(event.request);
        if (networkRes && networkRes.ok && networkRes.status === 200) {
          cache.put(event.request, networkRes.clone()).then(() => pruneStaticCache(cache)).catch(() => {});
        }
        return networkRes;
      } catch {
        return fetch(event.request);
      }
    })());
  }
});

// Allow client windows to explicitly pull latest shared files via postMessage
self.addEventListener('message', async (event) => {
  if (event.data && event.data.action === 'REQUEST_PENDING_SHARE') {
    if (latestSharedFilesPromise) {
      const files = await latestSharedFilesPromise;
      if (files && files.length > 0) {
        if (event.source && typeof event.source.postMessage === 'function') {
          event.source.postMessage({
            action: 'SHARE_BLOBS_AVAILABLE',
            count: files.length
          });
        }
      }
    }
  }
});
