'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

/**
 * The logo on top of the side menu. From any page it leads to the panel's first page; on that page it opens the
 * website, where the person stays signed in (its header leads back).
 */
export function HomeLogo({ home, sub }: { home: '/admin' | '/dashboard'; sub: string }) {
  const router = useRouter();
  return (
    <Link
      href={home}
      onClick={(e) => {
        // Looked up at the press. A student's Courses and Reminders have the same address as Home: from there, Home comes first.
        if (location.pathname !== home || new URLSearchParams(location.search).has('view') || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        router.push('/');
      }}
      className="flex min-w-0 items-center gap-2.5 px-2 pt-1"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white">
        <Image src="/logo.png" alt="" width={32} height={23} style={{ height: 'auto' }} />
      </span>
      <span>
        <span className="block text-sm font-bold tracking-tight">Al Midrar</span>
        <span className="block whitespace-nowrap text-xs text-white/60">{sub}</span>
      </span>
    </Link>
  );
}
