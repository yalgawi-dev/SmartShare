import { NextResponse } from 'next/server';
import { verifyAiRequest } from '@/lib/aiRouteGuard';

export async function GET(request: Request) {
  const guard = await verifyAiRequest(request, {
    bucket: 'env_test',
    maxPerHour: 15,
    requireAdmin: true,
  });
  if (guard instanceof NextResponse) return guard;

  const key = process.env.GEMINI_API_KEY;
  return NextResponse.json({
    hasKey: !!key,
    keyLength: key ? key.length : 0,
    prefix: key ? key.substring(0, 4) : null,
    envKeys: Object.keys(process.env).filter(k => k.includes('GEMINI'))
  });
}
