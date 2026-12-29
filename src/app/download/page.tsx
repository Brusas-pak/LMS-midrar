import { Suspense } from 'react';
import Image from 'next/image';
import QRCode from 'qrcode';
import { BellRing, Download, PlusSquare, Share, ShieldCheck, Smartphone, Trash2, WifiOff } from 'lucide-react';
import { PublicFooter, PublicHeader } from '../PublicFrame';
import { siteUrl } from '@/lib/siteUrl';
import { AndroidApp } from './AndroidApp';

export const metadata = {
  title: 'Download the Al Midrar app',
  description: 'Get the Al Midrar LMS app on your iPhone or Android phone: classes, exams, results and reminders in one tap.',
};

type Phone = 'iphone' | 'android';

/**
 * The store page once the app is published (server env PLAY_STORE_URL / APP_STORE_URL), only from the
 * real stores; until then null: Android gets our app file, and an iPhone puts the site on its Home Screen.
 */
function storeUrl(phone: Phone): string | null {
  const raw = (phone === 'android' ? process.env.PLAY_STORE_URL : process.env.APP_STORE_URL)?.trim() ?? '';
  try {
    const u = new URL(raw);
    const ok = u.protocol === 'https:' && (phone === 'android' ? u.hostname === 'play.google.com' : u.hostname === 'apps.apple.com');
    return ok ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Drawn on the server as SVG from our own address: no third-party QR service ever sees the link. */
async function qrFor(base: string, phone: Phone) {
  return QRCode.toString(storeUrl(phone) ?? `${base}/download?on=${phone}#${phone}`, {
    type: 'svg',
    margin: 0,
    errorCorrectionLevel: 'M',
    color: { dark: '#1d1b19', light: '#ffffff' },
  });
}

/** A phone drawn in CSS, with the QR on its screen. */
function PhoneMock({ phone, svg }: { phone: Phone; svg: string }) {
  const ios = phone === 'iphone';
  return (
    <div
      className={`relative mx-auto w-[232px] bg-[#16181d] p-[9px] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.45)] ring-1 ring-black/40 ${ios ? 'rounded-[44px]' : 'rounded-[30px]'}`}
      aria-hidden="true"
    >
      {/* Side buttons */}
      <span className={`absolute -right-[3px] top-28 h-14 w-[3px] rounded-r bg-[#2a2d34]`} />
      {ios && <span className="absolute -left-[3px] top-24 h-9 w-[3px] rounded-l bg-[#2a2d34]" />}
      {ios && <span className="absolute -left-[3px] top-36 h-9 w-[3px] rounded-l bg-[#2a2d34]" />}
      <div className={`relative flex h-[460px] flex-col items-center overflow-hidden bg-gradient-to-b from-[#fff7ef] to-white px-5 pt-11 text-[#1d1b19] ${ios ? 'rounded-[36px]' : 'rounded-[22px]'}`}>
        {/* Camera: Dynamic Island on iPhone, punch hole on Android */}
        {ios ? (
          <span className="absolute left-1/2 top-3 h-[22px] w-[74px] -translate-x-1/2 rounded-full bg-[#16181d]" />
        ) : (
          <span className="absolute left-1/2 top-3.5 h-3 w-3 -translate-x-1/2 rounded-full bg-[#16181d]" />
        )}
        {/* Status bar */}
        <div className="absolute inset-x-0 top-3.5 flex justify-between px-6 text-[10px] font-semibold">
          <span>9:41</span>
          <span className="tracking-tight">{ios ? '5G' : '4G  ▮'}</span>
        </div>
        <span className="mt-3 grid h-14 w-14 place-items-center rounded-2xl bg-white shadow-md ring-1 ring-black/5">
          <Image src="/app/icon-192.png" alt="" width={44} height={44} />
        </span>
        <p className="mt-3 text-base font-bold tracking-tight">Al Midrar LMS</p>
        <p className="text-[11px] text-[#6b645c]">{ios ? 'For iPhone and iPad' : 'For Android phones'}</p>
        <div className="mt-5 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-black/10">
          <div className="h-[128px] w-[128px] [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        </div>
        <p className="mt-4 text-center text-[11px] leading-snug text-[#6b645c]">
          Scan with your phone&apos;s camera
          <br />
          to install the app
        </p>
        {/* Home indicator / nav bar */}
        <span className={`absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-[#16181d]/80 ${ios ? 'h-1 w-24' : 'h-1 w-10'}`} />
      </div>
    </div>
  );
}

const STEPS: Record<Phone, { icon: typeof Share; text: string }[]> = {
  iphone: [
    { icon: Smartphone, text: 'Open this page in Safari on your iPhone.' },
    { icon: Share, text: 'Tap the Share button at the bottom of the screen.' },
    { icon: PlusSquare, text: 'Choose "Add to Home Screen", then tap Add.' },
    { icon: BellRing, text: 'Open Al Midrar from your Home Screen and turn on notifications.' },
  ],
  android: [
    { icon: Smartphone, text: 'Open this page on your Android phone.' },
    { icon: Download, text: 'Tap "Download the app", then open the file.' },
    { icon: ShieldCheck, text: 'If your phone asks, allow your browser to install it, then tap Install.' },
    { icon: BellRing, text: 'Open Al Midrar, sign in, and allow notifications.' },
    { icon: Trash2, text: 'Had the old one from Chrome? Hold its icon and choose Uninstall.' },
  ],
};

function PhoneBlock({ phone, svg, base }: { phone: Phone; svg: string; base: string }) {
  const ios = phone === 'iphone';
  const store = storeUrl(phone);
  const link = store ?? `${base}/dashboard?source=app`;
  return (
    <section id={phone} className="scroll-mt-24 rounded-3xl border border-line bg-surface p-6 shadow-sm has-[[data-here=phone]]:-order-1 sm:p-8">
      <p className="text-center text-xs font-bold uppercase tracking-[0.25em] text-brand">{ios ? 'iPhone · iOS' : 'Android'}</p>
      <div className="mt-6">
        <PhoneMock phone={phone} svg={svg} />
      </div>
      {!ios && !store && <AndroidApp />}
      {(ios || store) && <div className="mt-6 text-center">
        <p className="text-sm text-muted">On this phone already?</p>
        <a href={link} className="mt-1 inline-block break-all font-semibold text-brand-dark underline decoration-brand/40 underline-offset-4 hover:decoration-brand">
          {store ? (ios ? 'Open in the App Store' : 'Open in Google Play') : link.replace(/^https?:\/\//, '').replace('?source=app', '')}
        </a>
      </div>}
      <ol className="mt-6 space-y-3">
        {(store ? [{ icon: Download, text: ios ? 'Scan the code or tap the link, then tap Get in the App Store.' : 'Scan the code or tap the link, then tap Install in Google Play.' }, { icon: BellRing, text: 'Open Al Midrar, sign in, and allow notifications.' }] : STEPS[phone]).map((s, i) => (
          <li key={i} className="flex items-start gap-3 text-sm">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-dark">
              <s.icon size={15} />
            </span>
            <span className="pt-1.5">{s.text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

async function Phones() {
  const base = await siteUrl();
  const [ios, android] = await Promise.all([qrFor(base, 'iphone'), qrFor(base, 'android')]);
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <PhoneBlock phone="iphone" svg={ios} base={base} />
      <PhoneBlock phone="android" svg={android} base={base} />
    </div>
  );
}

function PhonesSkeleton() {
  return (
    <div className="grid gap-6 md:grid-cols-2" aria-busy="true">
      {[0, 1].map((i) => (
        <div key={i} className="h-[900px] animate-pulse rounded-3xl border border-line bg-surface" />
      ))}
    </div>
  );
}

const PERKS = [
  { icon: BellRing, title: 'Reminders on your phone', text: 'Class starting, exam open, result out, letter ready.' },
  { icon: Smartphone, title: 'One tap to class', text: 'Opens straight to your courses, full screen, no browser bars.' },
  { icon: WifiOff, title: 'Light and safe', text: 'No big download. Your data stays on our server, never on a shared phone.' },
];

export default function DownloadPage() {
  return (
    <div className="min-h-svh overflow-x-clip">
      <PublicHeader />
      <main>
        <section className="bg-night text-white">
          <div className="mx-auto max-w-5xl px-4 py-14 text-center sm:px-6">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">Get the app</p>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tight sm:text-5xl">Al Midrar LMS in your pocket</h1>
            <p className="mx-auto mt-3 max-w-2xl text-white/70">
              Scan the code for your phone, or open the link on it. Your classes, exams, results and reminders, one tap away.
            </p>
            <div className="mt-8 grid gap-3 text-left sm:grid-cols-3">
              {PERKS.map((p) => (
                <div key={p.title} className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                  <p.icon size={18} className="text-brand" />
                  <p className="mt-2 font-semibold tracking-tight">{p.title}</p>
                  <p className="mt-1 text-sm text-white/60">{p.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
        <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
          <Suspense fallback={<PhonesSkeleton />}>
            <Phones />
          </Suspense>
          <p className="mt-8 text-center text-sm text-muted">
            App Store and Google Play versions are coming. Until then the app comes straight from our site, free and safe.
          </p>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
