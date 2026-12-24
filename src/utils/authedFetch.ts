'use client';

import { auth } from '@/lib/firebase';

/**
 * Single Source of Truth Authenticated Fetch helper for all AI & protected server endpoints (Rules 2, 4, 22).
 * Automatically attaches `Authorization: Bearer <Firebase ID Token>` while preserving FormData & JSON headers cleanly.
 */
export async function authedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || undefined);

  try {
    const currentUser = auth.currentUser;
    if (currentUser) {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }
  } catch (err) {
    console.warn('[authedFetch] Failed retrieving Firebase ID token:', err);
  }

  return fetch(input, {
    ...init,
    headers,
  });
}
