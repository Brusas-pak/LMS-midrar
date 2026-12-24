import Image from 'next/image';
import type { ReactNode } from 'react';
import { ThemeToggle } from './ThemeToggle';
import { BackButton } from './BackButton';

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="auth-shell relative flex min-h-screen items-center justify-center px-4 py-12">
      <BackButton className="absolute left-4 top-4" />
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image className="logo-img" src="/logo.png" alt="Al Midrar Institute" width={120} height={85} priority style={{ height: "auto" }} />
          <h1 className="mt-4 text-2xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        </div>
        <div className="card p-6">{children}</div>
      </div>
    </main>
  );
}
