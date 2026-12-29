import Link from 'next/link';
import { SearchX } from 'lucide-react';

export const metadata = { title: 'Page not found' };

/** Any address that does not exist, or that this person may not open (we do not say which). */
export default function NotFound() {
  return (
    <div className="grid min-h-[70svh] place-items-center px-5 py-16 text-center">
      <div className="max-w-md">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-brand-soft text-brand-dark"><SearchX size={28} /></span>
        <h1 className="mt-5 text-2xl font-bold tracking-tight">This page is not open</h1>
        <p className="mt-2 text-sm text-muted">The link may be old, or your access to this course has ended. You can ask for more time from your dashboard.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/dashboard" className="btn-primary">Go to my dashboard</Link>
          <Link href="/" className="btn-ghost">Home</Link>
        </div>
      </div>
    </div>
  );
}
