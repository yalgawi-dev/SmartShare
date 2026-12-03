import crypto from 'crypto';
import { NextResponse } from 'next/server';

const HANDOFF_TTL_MS = 90 * 1000; // 90 seconds short-lived window
const FIREBASE_CUSTOM_TOKEN_AUD =
  'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';

function getServiceAccount() {
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  const webApiKey = (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '').trim();
  return { clientEmail, privateKey, webApiKey };
}

function deriveAesKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret).digest();
}

function encryptHandoffPayload(payload: { uid: string; exp: number; jti: string }, secret: string): string {
  const key = deriveAesKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `ho_${Buffer.concat([iv, tag, encrypted]).toString('base64url')}`;
}

function decryptHandoffPayload(
  code: string,
  secret: string
): { uid: string; exp: number; jti: string } | null {
  if (!code.startsWith('ho_')) return null;
  const raw = Buffer.from(code.slice(3), 'base64url');
  if (raw.length < 12 + 16 + 2) return null;
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  const key = deriveAesKey(secret);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8'));
}

function base64UrlJson(obj: Record<string, any>): string {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

/**
 * Pure Node.js crypto RS256 Firebase Custom Token signer (zero firebase-admin dependency,
 * 0ms cold-start overhead, never crashes on Vercel Turbopack).
 */
function signFirebaseCustomToken(uid: string, clientEmail: string, privateKey: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlJson({ alg: 'RS256', typ: 'JWT' });
  const payload = base64UrlJson({
    iss: clientEmail,
    sub: clientEmail,
    aud: FIREBASE_CUSTOM_TOKEN_AUD,
    iat: nowSec,
    exp: nowSec + 3600,
    uid,
  });
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKey).toString('base64url');
  return `${signingInput}.${signature}`;
}

/**
 * POST /api/auth/handoff
 * Verifies the caller's Firebase ID token via Identity Toolkit REST API and returns
 * a 90-second AES-256-GCM authenticated handoff code.
 */
export async function POST(request: Request) {
  try {
    const { clientEmail, privateKey, webApiKey } = getServiceAccount();
    if (!clientEmail || !privateKey || !webApiKey) {
      return NextResponse.json(
        { error: 'missing_server_config', hasEmail: Boolean(clientEmail), hasKey: Boolean(privateKey) },
        { status: 503 }
      );
    }

    const authHeader = request.headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return NextResponse.json({ error: 'Missing Authorization Bearer token' }, { status: 401 });
    }

    const idToken = match[1].trim();
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );

    if (!verifyRes.ok) {
      return NextResponse.json({ error: 'Invalid Firebase ID token' }, { status: 401 });
    }

    const verifyJson = await verifyRes.json();
    const uid = verifyJson?.users?.[0]?.localId;
    if (!uid || typeof uid !== 'string') {
      return NextResponse.json({ error: 'User not found for token' }, { status: 401 });
    }

    const code = encryptHandoffPayload(
      {
        uid,
        exp: Date.now() + HANDOFF_TTL_MS,
        jti: crypto.randomBytes(8).toString('hex'),
      },
      privateKey
    );

    return NextResponse.json({ code, expiresInSec: 90 });
  } catch (err: any) {
    console.error('[auth/handoff POST] error:', err?.message || err);
    return NextResponse.json({ error: 'Failed to mint handoff code' }, { status: 500 });
  }
}

/**
 * GET /api/auth/handoff?code=...
 * Decrypts & validates the short-lived handoff code and returns a freshly signed
 * Firebase RS256 Custom Token for `signInWithCustomToken(auth, customToken)`.
 */
export async function GET(request: Request) {
  try {
    const { clientEmail, privateKey } = getServiceAccount();
    if (!clientEmail || !privateKey) {
      return NextResponse.json(
        { error: 'missing_server_config', hasEmail: Boolean(clientEmail), hasKey: Boolean(privateKey) },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(request.url);
    const code = (searchParams.get('code') || '').trim();
    if (!code || !code.startsWith('ho_')) {
      return NextResponse.json({ error: 'Invalid code' }, { status: 400 });
    }

    let payload: { uid: string; exp: number; jti: string } | null = null;
    try {
      payload = decryptHandoffPayload(code, privateKey);
    } catch {
      return NextResponse.json({ error: 'Invalid or tampered code' }, { status: 401 });
    }

    if (!payload?.uid || !payload.exp || Date.now() > payload.exp) {
      return NextResponse.json({ error: 'Code expired' }, { status: 410 });
    }

    const customToken = signFirebaseCustomToken(payload.uid, clientEmail, privateKey);
    return NextResponse.json({ customToken });
  } catch (err: any) {
    console.error('[auth/handoff GET] error:', err?.message || err);
    return NextResponse.json({ error: 'Failed to redeem handoff code' }, { status: 500 });
  }
}
