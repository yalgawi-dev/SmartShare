import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'יומן MySpace',
  description: 'גישה ישירה בלחיצה אחת ליומן המרכזי שלך (אישי, משמורת, ילדים ופרויקטים).',
  manifest: '/calendar-manifest.json',
  icons: {
    icon: [
      { url: '/icons/calendar-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/calendar-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/icons/calendar-192x192.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'יומן MySpace',
  },
};

export default function CalendarLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
