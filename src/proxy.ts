import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Next.js 16 Proxy (`src/proxy.ts`):
 * Enables a dedicated Calendar Origin (e.g. `myspace-calendar.vercel.app` or `cal.myspace.co.il`)
 * pointing to the EXACT same Vercel deployment & Firebase database (`myspace-da215`).
 *
 * Because Chrome Android requires a separate Origin to allow installing a 2nd independent PWA icon,
 * any host starting with `cal.` or containing `calendar` automatically serves `/calendar` at `/`
 * and `/calendar-manifest.json` at `/manifest.json` — zero code duplication (Rule 2 & 4).
 */
export function proxy(request: NextRequest) {
  const host = (request.headers.get('host') || '').toLowerCase();
  const isCalendarHost = host.startsWith('cal.') || host.includes('calendar');
  const { pathname } = request.nextUrl;

  if (!isCalendarHost) {
    // Samsung Internet WebAPK minting server fails ("Download failed") on POST multipart share_target manifests.
    // Serve a Samsung-safe manifest (identical app & true PNG icons, without POST share_target) so 1-tap install succeeds 100%!
    if (pathname === '/manifest.json') {
      const ua = (request.headers.get('user-agent') || '').toLowerCase();
      if (ua.includes('samsungbrowser')) {
        const url = request.nextUrl.clone();
        url.pathname = '/manifest-samsung.json';
        const res = NextResponse.rewrite(url);
        res.headers.set('Vary', 'User-Agent');
        res.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
        return res;
      }
      const res = NextResponse.next();
      res.headers.set('Vary', 'User-Agent');
      res.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
      return res;
    }
    return NextResponse.next();
  }

  if (pathname === '/') {
    const url = request.nextUrl.clone();
    url.pathname = '/calendar';
    return NextResponse.rewrite(url);
  }

  if (pathname === '/manifest.json') {
    const url = request.nextUrl.clone();
    url.pathname = '/calendar-manifest.json';
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/manifest.json'],
};
