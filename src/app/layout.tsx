import type { Metadata } from 'next';
import { Amiri, DM_Sans, Great_Vibes } from 'next/font/google';
import './globals.css';

// UI font: DM Sans, the free look-alike of Circular Std used by the institute's current LMS.
// No metric fallback: its fallback is Arial, which has Arabic letters and would catch Urdu before Amiri.
const ui = DM_Sans({ variable: '--font-ui', subsets: ['latin'], adjustFontFallback: false });
// Urdu / Arabic text: the browser falls back to Amiri letter by letter, since DM Sans has no Arabic script.
const amiri = Amiri({ variable: '--font-urdu', subsets: ['arabic', 'latin'], weight: ['400', '700'], adjustFontFallback: false });
// Handwritten style for names on certificates only, so it is not preloaded on every page.
const script = Great_Vibes({ variable: '--font-script', subsets: ['latin'], weight: '400', preload: false });

export const metadata: Metadata = {
  title: { default: 'Al Midrar LMS', template: '%s · Al Midrar LMS' },
  description: 'Al Midrar Institute learning portal',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${ui.variable} ${amiri.variable} ${script.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
