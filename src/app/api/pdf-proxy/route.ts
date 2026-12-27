import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

/**
 * Edge Zero-Buffer Streaming Binary Proxy:
 * Runs on Vercel's Edge Network POP closest to the user (zero cold start, zero 4.5MB Node payload cap,
 * zero 60s Node serverless slowdown). Streams raw binary bytes directly from Firebase Storage CDN
 * with full Range / Content-Length pass-through while preserving 100% original binary quality.
 */
export async function GET(req: NextRequest) {
  const targetUrl = req.nextUrl.searchParams.get('url');
  if (!targetUrl) {
    return new NextResponse('Missing url parameter', { status: 400 });
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return new NextResponse('Invalid protocol', { status: 400 });
    }
  } catch {
    return new NextResponse('Invalid url parameter', { status: 400 });
  }

  try {
    const upstreamHeaders: Record<string, string> = {};
    const rangeHeader = req.headers.get('range');
    if (rangeHeader) {
      upstreamHeaders['Range'] = rangeHeader;
    }

    const res = await fetch(parsedUrl.toString(), {
      headers: upstreamHeaders,
      redirect: 'follow',
    });

    if (!res.ok && res.status !== 206) {
      return new NextResponse(`Failed to fetch remote file: ${res.status} ${res.statusText}`, { status: res.status });
    }

    const contentType = res.headers.get('content-type') || 'application/pdf';
    const contentLength = res.headers.get('content-length');
    const contentRange = res.headers.get('content-range');
    const acceptRanges = res.headers.get('accept-ranges');

    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
    };
    if (contentLength) headers['Content-Length'] = contentLength;
    if (contentRange) headers['Content-Range'] = contentRange;
    if (acceptRanges) headers['Accept-Ranges'] = acceptRanges;

    return new NextResponse(res.body, {
      status: res.status,
      headers,
    });
  } catch (err: any) {
    console.error('PDF proxy error:', err);
    return new NextResponse(err?.message || 'Proxy error', { status: 500 });
  }
}
