import Image from 'next/image';
import { WifiOff } from 'lucide-react';
import { RetryButton } from './RetryButton';

export const metadata = { title: 'No internet' };

/** Shown by the app (service worker) when a page cannot load without internet. Public, holds no data. */
export default function OfflinePage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-paper p-6">
      <div className="card w-full max-w-sm p-8 text-center">
        <Image src="/app/icon-192.png" alt="Al Midrar" width={64} height={64} className="mx-auto rounded-2xl" />
        <span className="mx-auto mt-5 grid h-11 w-11 place-items-center rounded-full bg-brand-soft text-brand-dark">
          <WifiOff size={20} />
        </span>
        <h1 className="mt-3 text-lg font-bold tracking-tight">No internet</h1>
        <p className="mt-1 text-sm text-muted">Check your Wi-Fi or mobile data, then try again. Your classes and lessons need the internet.</p>
        <div className="mt-5">
          <RetryButton />
        </div>
      </div>
    </main>
  );
}
