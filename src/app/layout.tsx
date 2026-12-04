import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

import type { Viewport } from "next";

export const metadata: Metadata = {
  metadataBase: new URL("https://smart-share-tvwn-delta.vercel.app"),
  title: "MySpace — שיתוף מסמכים, תוכניות וניהול מרחבים",
  description: "צפייה מאובטחת במסמכים, תוכניות והתחשבנויות משותפות באפליקציית MySpace.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/myspace_logo.png", type: "image/png" },
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/icon-192x192.png",
  },
  openGraph: {
    title: "MySpace — שיתוף מסמכים, תוכניות וניהול מרחבים",
    description: "צפייה מאובטחת במסמכים, תוכניות והתחשבנויות משותפות באפליקציית MySpace.",
    url: "https://smart-share-tvwn-delta.vercel.app",
    siteName: "MySpace",
    images: [
      {
        url: "https://smart-share-tvwn-delta.vercel.app/myspace_logo.png",
        width: 512,
        height: 512,
        alt: "MySpace",
      },
    ],
    type: "website",
    locale: "he_IL",
  },
  twitter: {
    card: "summary",
    title: "MySpace — שיתוף מסמכים, תוכניות וניהול מרחבים",
    description: "צפייה מאובטחת במסמכים, תוכניות והתחשבנויות משותפות באפליקציית MySpace.",
    images: ["https://smart-share-tvwn-delta.vercel.app/myspace_logo.png"],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "MySpace",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

import { Providers } from "./Providers";

import GlobalPWAPrompt from "../components/GlobalPWAPrompt";
import GlobalFloatingBackButton from "../components/common/GlobalFloatingBackButton";
import VersionUpdateBanner from "../components/common/VersionUpdateBanner";
import GlobalUploadProgressDock from "../components/common/GlobalUploadProgressDock";


export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="he" dir="rtl" className={`${geistSans.variable} ${geistMono.variable}`}>
      <head>
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.addEventListener('beforeinstallprompt', function(e) {
                e.preventDefault();
                window.deferredPWAInstallPrompt = e;
              });
            `
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://firestore.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://identitytoolkit.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://securetoken.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://smart-share-tvwn-delta.vercel.app" crossOrigin="anonymous" />
        {/* Load only core UI fonts eagerly (75% smaller font payload on mobile cold boot!) */}
        <link href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;500;700;800&family=Rubik:wght@400;500;700&display=swap" rel="stylesheet" />
        {/* <link href="https://cdn.fontsource.org/assets/fonts/gveret-levin@latest/index.css" rel="stylesheet" /> */}
      </head>
      <body>
        <Providers>
          <VersionUpdateBanner />
          <GlobalUploadProgressDock />
          {children}
          <GlobalFloatingBackButton />
          <GlobalPWAPrompt />
        </Providers>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', () => {
                  navigator.serviceWorker.register('/sw.js').then((reg) => {
                    console.log('SW registered:', reg.scope);
                  }).catch((err) => {
                    console.warn('SW registration failed:', err);
                  });
                });
              }
            `
          }}
        />
      </body>
    </html>
  );
}
