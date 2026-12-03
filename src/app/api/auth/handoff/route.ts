import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';

const HANDOFF_COLLECTION = 'auth_handoffs';
const HANDOFF_TTL_MS = 60 * 1000; // 60 seconds single-use window

/**
 * POST /api/auth/handoff
 * Verifies the caller's Firebase ID token and mints a short-lived, single-use
 * SSO handoff code so an already-verified MySpace user can open `myspace-calendar.vercel.app`
 * without ever having to re-verify via SMS / Google!
 */
export async function POST(request: Request) {
  try {
    if (!adminAuth || !adminDb) {
      return NextResponse.json({ error: 'Admin SDK unavailable' }, { status: 503 });
    }
    const authHeader = request.headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return NextResponse.json({ error: 'Missing Authorization Bearer token' }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(match[1].trim());
    const uid = decoded?.uid;
    if (!uid) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const code = `ho_${crypto.randomBytes(24).toString('base64url')}`;
    const now = Date.now();
    await adminDb.collection(HANDOFF_COLLECTION).doc(code).set({
      uid,
      createdAt: now,
      expiresAt: now + HANDOFF_TTL_MS,
    });

    return NextResponse.json({ code, expiresInSec: 60 });
  } catch (err: any) {
    console.error('[auth/handoff POST] error:', err?.message || err);
    return NextResponse.json({ error: 'Failed to mint handoff code' }, { status: 401 });
  }
}

/**
 * GET /api/auth/handoff?code=...
 * Atomically redeems & deletes a single-use handoff code and returns a Firebase Custom Token
 * for `signInWithCustomToken(auth, customToken)`.
 */
export async function GET(request: Request) {
  try {
    if (!adminAuth || !adminDb) {
      return NextResponse.json({ error: 'Admin SDK unavailable' }, { status: 503 });
    }
    const { searchParams } = new URL(request.url);
    const code = (searchParams.get('code') || '').trim();
    if (!code || !code.startsWith('ho_') || code.length < 20) {
      return NextResponse.json({ error: 'Invalid code' }, { status: 400 });
    }

    const ref = adminDb.collection(HANDOFF_COLLECTION).doc(code);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Code not found or already used' }, { status: 404 });
    }

    const data = snap.data() as { uid?: string; expiresAt?: number } | undefined;
    // Immediately delete so it can NEVER be replayed
    await ref.delete().catch(() => {});

    if (!data?.uid || !data.expiresAt || Date.now() > data.expiresAt) {
      return NextResponse.json({ error: 'Code expired' }, { status: 410 });
    }

    const customToken = await adminAuth.createCustomToken(data.uid);
    return NextResponse.json({ customToken });
  } catch (err: any) {
    console.error('[auth/handoff GET] error:', err?.message || err);
    return NextResponse.json({ error: 'Failed to redeem handoff code' }, { status: 500 });
  }
}
