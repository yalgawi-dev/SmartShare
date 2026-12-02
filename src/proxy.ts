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

  if (!isCalendarHost) {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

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
