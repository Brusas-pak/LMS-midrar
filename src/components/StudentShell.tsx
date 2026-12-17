import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Award, LogOut } from 'lucide-react';
import { logout } from '@/app/actions/auth';
import { ThemeToggle } from './ThemeToggle';

/** Header and page frame for the student side. */
export function StudentShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-surface/85 px-4 backdrop-blur sm:px-6">
        <Link href="/dashboard" className="flex items-center gap-2">
          <Image className="logo-img" src="/logo.png" alt="" width={44} height={31} style={{ height: 'auto' }} />
          <span className="text-sm font-bold tracking-tight">Al Midrar LMS</span>
        </Link>
        <div className="flex items-center gap-1">
          <ThemeToggle className="mr-1" />
          <Link href="/dashboard/certificates" className="btn-ghost">
            <Award size={16} /> <span className="hidden sm:inline">Certificates</span>
          </Link>
          <form action={logout}>
            <button className="btn-ghost"><LogOut size={16} /> <span className="hidden sm:inline">Sign out</span></button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">{children}</main>
    </div>
  );
}
