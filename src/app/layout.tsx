import type { Metadata, Viewport } from 'next';
import { Amiri, DM_Sans, Great_Vibes } from 'next/font/google';
import { VersionWatch } from '@/components/VersionWatch';
import { AppUpdate } from '@/components/AppUpdate';
import { Occasion } from '@/components/Occasion';
import { AppServiceWorker, OldAppNotice } from '@/components/AppInstall';
import { AppBack } from '@/components/AppBack';
import { Suspense } from 'react';
import { TapBar } from '@/components/TapBar';
import { PullRefresh } from '@/components/PullRefresh';
import { ClassDock } from '@/components/ClassDock';
import './globals.css';

// UI font: DM Sans, the free look-alike of Circular Std used by the institute's current LMS.
// No metric fallback: its fallback is Arial, which has Arabic letters and would catch Urdu before Amiri.
const ui = DM_Sans({ variable: '--font-ui', subsets: ['latin'], adjustFontFallback: false });
// Urdu / Arabic text: the browser falls back to Amiri letter by letter, since DM Sans has no Arabic script.
const amiri = Amiri({ variable: '--font-urdu', subsets: ['arabic', 'latin'], weight: ['400', '700'], adjustFontFallback: false });
// Handwritten style for names on certificates only, so it is not preloaded on every page.
const script = Great_Vibes({ variable: '--font-script', subsets: ['latin'], weight: '400', preload: false });

const site = process.env.SITE_URL?.trim() || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000');

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: 'Al Midrar LMS', template: '%s · Al Midrar LMS' },
  description: 'Al Midrar Institute learning portal',
  applicationName: 'Al Midrar LMS',
  // The picture and text a link to this site shows in WhatsApp and Facebook.
  openGraph: { siteName: 'Al Midrar LMS', type: 'website', locale: 'en', images: [{ url: '/app/share.jpg', width: 1200, height: 630, alt: 'Al Midrar LMS' }] },
  twitter: { card: 'summary_large_image' },
  // Demo stays out of search results until SITE_INDEXABLE=1 on the company domain (see next.config.ts).
  ...(process.env.SITE_INDEXABLE === '1' ? {} : { robots: { index: false, follow: false } }),
  // Installable on an iPhone only (app/manifest.webmanifest/route.ts).
  manifest: '/manifest.webmanifest',
  // Installed on an iPhone: opens full screen with its own name under the icon.
  appleWebApp: { capable: true, title: 'Al Midrar', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#171717' },
  ],
};

const THEME_SCRIPT = `try{if(localStorage.getItem('theme')==='dark')document.documentElement.classList.add('dark');if(localStorage.getItem('nav')==='closed')document.documentElement.dataset.nav='closed'}catch(e){}try{if(/AlMidrarApp/.test(navigator.userAgent)||matchMedia('(display-mode: standalone)').matches)document.documentElement.dataset.app='1';var v=/[?&]view=(courses|explore|reminders)/.exec(location.search);if(v)document.documentElement.dataset.view=v[1]==='reminders'?'reminders':'courses'}catch(e){}`;

// Next 16.4 joins the new section to the one the page was opened with ("/#welfare#courses").
// Runs before the router starts, so every address it writes keeps only the last section.
const HASH_SCRIPT = `(function(){function c(u){u=String(u);var a=u.indexOf('#'),b=u.lastIndexOf('#');return a===b?u:u.slice(0,a)+u.slice(b)}var h=history;['replaceState','pushState'].forEach(function(k){var f=h[k];h[k]=function(s,t,u){return f.call(h,s,t,u==null?u:c(u))}});if(location.hash.indexOf('#',1)>0)h.replaceState(h.state,'',location.href)})()`;

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${ui.variable} ${amiri.variable} ${script.variable} h-full antialiased`}>
      <head>
        {/* Apply the saved theme, and app mode inside our phone app, before the first paint, so nothing flashes. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: HASH_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <Suspense fallback={null}><TapBar /></Suspense>
        <PullRefresh />
        <AppBack />
        {children}
        <ClassDock />
        <VersionWatch />
        <AppServiceWorker />
        <OldAppNotice />
        <AppUpdate />
        <Occasion />
      </body>
    </html>
  );
}
