'use client';

import { Suspense, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

const KEY = 'lms-nav';
const ROOTS = ['/', '/admin', '/dashboard'];

// Pages that exist on their own, so the button can fall back to them.
const PAGES = [
  /^\/admin\/(courses|users|results|certificates|invoices|support|website)$/,
  /^\/admin\/batches\/\d+$/,
  /^\/dashboard\/(certificates|invoices|profile|support)$/,
  /^\/learn\/\d+$/,
];

/** Where "Back" goes when this tab has no earlier page of ours: the page one level up. */
function parentOf(path: string): string {
  if (path.startsWith('/admin/exams/')) return '/admin/courses';
  const parts = path.split('/').filter(Boolean);
  while (parts.length > 1) {
    parts.pop();
    const p = '/' + parts.join('/');
    if (ROOTS.includes(p) || PAGES.some((r) => r.test(p))) return p;
  }
  if (path.startsWith('/admin')) return '/admin';
  if (path.startsWith('/dashboard') || path.startsWith('/learn')) return '/dashboard';
  return '/';
}

/**
 * Goes to the previous page of this site, like the browser's back button. If the person opened this page
 * directly (a link, a new tab), it goes one level up instead of leaving the site.
 * How many of our pages this tab has seen is kept in sessionStorage (this tab only, nothing personal).
 */
export function BackButton({ className = '' }: { className?: string }) {
  // The path is request data: read it inside Suspense so pages can still prerender their shell.
  return (
    <Suspense fallback={null}>
      <Back className={className} />
    </Suspense>
  );
}

function Back({ className }: { className: string }) {
  // Vercel's server names the home page "/index"; the browser calls it "/". Without this they disagree while the page loads.
  const raw = usePathname();
  const path = raw === '/index' ? '/' : raw;
  const router = useRouter();

  useEffect(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(KEY) || '{}') as { last?: string; depth?: number };
      if (s.last !== path) sessionStorage.setItem(KEY, JSON.stringify({ last: path, depth: (s.depth ?? 0) + 1 }));
    } catch {
      // storage off: the button still works, using the fallback
    }
  }, [path]);

  if (ROOTS.includes(path)) return null;

  const back = () => {
    let depth = 0;
    try {
      depth = (JSON.parse(sessionStorage.getItem(KEY) || '{}') as { depth?: number }).depth ?? 0;
    } catch {}
    if (depth > 1) {
      // arriving on the earlier page adds one again, so this leaves depth one lower
      try {
        sessionStorage.setItem(KEY, JSON.stringify({ last: path, depth: depth - 2 }));
      } catch {}
      router.back();
    } else {
      router.push(parentOf(path));
    }
  };

  return (
    <button
      type="button"
      onClick={back}
      title="Back"
      aria-label="Back"
      className={`group inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-line bg-surface text-sm font-semibold text-muted transition hover:border-brand hover:text-brand sm:w-auto sm:pl-2.5 sm:pr-3.5 ${className}`}
    >
      <ArrowLeft size={16} className="transition-transform group-hover:-translate-x-0.5" />
      <span className="hidden sm:inline">Back</span>
    </button>
  );
}
