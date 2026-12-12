import type { Metadata } from 'next';
import { Amiri, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

// No metric fallback for Jakarta: its fallback is Arial, which has Arabic letters and would catch Urdu before Amiri.
const jakarta = Plus_Jakarta_Sans({ variable: '--font-jakarta', subsets: ['latin'], adjustFontFallback: false });
// Urdu / Arabic text: the browser falls back to Amiri letter by letter, since Jakarta has no Arabic script.
const amiri = Amiri({ variable: '--font-urdu', subsets: ['arabic'], weight: ['400', '700'], adjustFontFallback: false });

export const metadata: Metadata = {
  title: { default: 'Al Midrar LMS', template: '%s · Al Midrar LMS' },
  description: 'Al Midrar Institute learning portal',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${amiri.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
