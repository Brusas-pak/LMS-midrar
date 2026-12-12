import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { logout } from '@/app/actions/auth';

/** Header and page frame for the student side. */
export function StudentShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-white/85 px-4 backdrop-blur sm:px-6">
        <Link href="/dashboard" className="flex items-center gap-2">
          <Image src="/logo.png" alt="" width={44} height={31} style={{ height: 'auto' }} />
          <span className="text-sm font-bold tracking-tight">Al Midrar LMS</span>
        </Link>
        <form action={logout}>
          <button className="btn-ghost"><LogOut size={16} /> Sign out</button>
        </form>
      </header>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">{children}</main>
    </div>
  );
}
