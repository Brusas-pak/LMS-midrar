import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { PublicFooter, PublicHeader } from '@/app/PublicFrame';

/** Login / Register page in the style of the old LMS: two tabs over one narrow form, under the site header. */
export function AuthTabs({ tab, heading, children }: { tab: 'login' | 'register' | null; heading: string; children: ReactNode }) {
  const t = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? 'page' : undefined}
      className={`relative px-5 pb-3 text-lg font-semibold uppercase tracking-wide transition-colors ${on ? 'text-ink' : 'text-muted hover:text-ink'}`}
    >
      {label}
      <span className={`absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-brand transition-transform duration-300 ${on ? 'scale-x-100' : 'scale-x-0'}`} />
    </Link>
  );
  return (
    <div className="auth-shell flex min-h-screen flex-col bg-surface">
      <PublicHeader />
      <main className="flex-1 px-4 pb-20 pt-12">
        <div className="mx-auto w-full max-w-sm">
          {/* In the phone app the website header is hidden, so the logo sits here. */}
          <Image className="logo-img app-only mx-auto mb-8 block" src="/logo.png" alt="Al Midrar Institute" width={120} height={85} priority style={{ height: 'auto' }} />
          {tab && <nav className="flex justify-center border-b border-line">
            {t('/login', 'Login', tab === 'login')}
            {t('/signup', 'Register', tab === 'register')}
          </nav>}
          <h1 className="rise mt-8 text-center text-xl font-bold tracking-tight">{heading}</h1>
          <div className="rise mt-6">{children}</div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
