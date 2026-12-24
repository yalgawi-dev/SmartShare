import { NextResponse } from 'next/server';

interface RateLimitEntry {
  timestamps: number[];
}

// Per-instance sliding window store (zero Firestore read cost per AI call!)
const rateLimitStore = new Map<string, RateLimitEntry>();

// Short 5-minute verified-token cache so repeat requests from the same signed-in user take 0ms
const verifiedTokenCache = new Map<string, { uid: string; email?: string; expiresAt: number }>();
const TOKEN_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_TOKEN_CACHE_KEYS = 500;

const WINDOW_MS = 60 * 60 * 1000; // 1 hour sliding window
const MAX_STORE_KEYS = 2000;

function extractClientIp(request: Request): string {
  const fwd = request.headers.get('x-forwarded-for') || '';
  if (fwd) return fwd.split(',')[0].trim();
  return request.headers.get('x-real-ip') || 'unknown';
}

function checkSlidingWindow(key: string, maxRequests: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;

  // Periodic lightweight cleanup to keep memory tiny
  if (rateLimitStore.size > MAX_STORE_KEYS) {
    for (const [k, v] of rateLimitStore.entries()) {
      const fresh = v.timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) rateLimitStore.delete(k);
      else v.timestamps = fresh;
    }
  }

  const entry = rateLimitStore.get(key) || { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] || now;
    const retryAfterSec = Math.max(30, Math.ceil((oldest + WINDOW_MS - now) / 1000));
    rateLimitStore.set(key, entry);
    return { allowed: false, retryAfterSec };
  }

  entry.timestamps.push(now);
  rateLimitStore.set(key, entry);
  return { allowed: true, retryAfterSec: 0 };
}

export interface AiGuardOptions {
  /** Logical endpoint bucket name (e.g. 'ocr', 'extract_vocab', 'assistant_chat') */
  bucket: string;
  /** Max requests per hour per authenticated user */
  maxPerHour: number;
  /** If true, allows unauthenticated callers with a strict IP limit (e.g. pre-login install-vision) */
  allowGuest?: boolean;
  /** Max requests per hour per IP when allowGuest is true */
  guestMaxPerHour?: number;
  /** Require Super Admin account (for diagnostic endpoints like /api/ocr-test) */
  requireAdmin?: boolean;
}

export interface AiGuardResult {
  ok: true;
  uid: string | null;
  email?: string;
}

const ADMIN_EMAILS = new Set(['yalgawi@gmail.com', 'yehuda.algawi@gmail.com']);

/**
 * Single Source of Truth Server Guard for all Gemini AI & diagnostic endpoints (Rules 2, 4, 22):
 * 1. Cryptographically verifies Firebase ID Token (`Authorization: Bearer <token>`) via Firebase Admin Auth.
 * 2. Enforces sliding-window per-user & per-IP rate limiting so bots/scrapers can NEVER burn GEMINI_API_KEY quota!
 */
/**
 * Pure serverless Firebase ID Token verifier via Google Identity Toolkit REST API.
 * Zero `firebase-admin/auth` dependency so it NEVER crashes Next.js 16 / Turbopack on Vercel cold start!
 */
async function verifyTokenViaIdentityToolkit(idToken: string): Promise<{ uid: string; email?: string } | null> {
  if (!idToken) return null;

  const now = Date.now();
  const cached = verifiedTokenCache.get(idToken);
  if (cached && cached.expiresAt > now) {
    return { uid: cached.uid, email: cached.email };
  }

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const user = data?.users?.[0];
    if (!user?.localId) return null;

    if (verifiedTokenCache.size > MAX_TOKEN_CACHE_KEYS) {
      for (const [k, v] of verifiedTokenCache.entries()) {
        if (v.expiresAt <= now) verifiedTokenCache.delete(k);
      }
    }
    verifiedTokenCache.set(idToken, {
      uid: user.localId,
      email: user.email,
      expiresAt: now + TOKEN_CACHE_TTL_MS,
    });

    return { uid: user.localId, email: user.email };
  } catch {
    return null;
  }
}

export async function verifyAiRequest(
  request: Request,
  options: AiGuardOptions
): Promise<AiGuardResult | NextResponse> {
  const ip = extractClientIp(request);
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  let verifiedUid: string | null = null;
  let verifiedEmail: string | undefined = undefined;

  if (bearerToken) {
    const restUser = await verifyTokenViaIdentityToolkit(bearerToken);
    if (restUser) {
      verifiedUid = restUser.uid;
      verifiedEmail = restUser.email;
    }

    if (!verifiedUid && !options.allowGuest) {
      return NextResponse.json(
        { error: 'פג תוקף ההתחברות. רענן את האפליקציה ונסה שוב.' },
        { status: 401 }
      );
    }
  }

  if (options.requireAdmin) {
    const isAdmin = Boolean(verifiedEmail && ADMIN_EMAILS.has(verifiedEmail.toLowerCase()));
    if (!verifiedUid || !isAdmin) {
      return NextResponse.json({ error: 'Forbidden — Admin access required' }, { status: 403 });
    }
  }

  if (!verifiedUid) {
    if (!options.allowGuest) {
      return NextResponse.json(
        { error: 'יש להתחבר לחשבון כדי להשתמש בסריקת AI.' },
        { status: 401 }
      );
    }
    const guestCap = options.guestMaxPerHour ?? 10;
    const rl = checkSlidingWindow(`${options.bucket}:ip:${ip}`, guestCap);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'בוצעו יותר מדי בקשות זמניות. נסה שוב בעוד מספר דקות.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
      );
    }
    return { ok: true, uid: null };
  }

  // Authenticated user rate limit (plus secondary IP guard against compromised multi-account spam)
  const userRl = checkSlidingWindow(`${options.bucket}:uid:${verifiedUid}`, options.maxPerHour);
  if (!userRl.allowed) {
    return NextResponse.json(
      { error: 'הגעת למגבלת הסריקות השעתית שלך. נסה שוב בעוד מספר דקות.' },
      { status: 429, headers: { 'Retry-After': String(userRl.retryAfterSec) } }
    );
  }

  const ipRl = checkSlidingWindow(`${options.bucket}:ip_burst:${ip}`, options.maxPerHour * 3);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: 'עומס בקשות זמני מהרשת שלך. נסה שוב בעוד מספר דקות.' },
      { status: 429, headers: { 'Retry-After': String(ipRl.retryAfterSec) } }
    );
  }

  return { ok: true, uid: verifiedUid, email: verifiedEmail };
}
