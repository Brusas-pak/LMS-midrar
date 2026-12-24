'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Award, BellRing, BookOpen, ChevronLeft, UserRound } from 'lucide-react';

/*
 * Phone app chrome: shown only when <html data-app> is set (inside our Android/iPhone app or an
 * installed web app, see the first script in app/layout.tsx). The website never shows it.
 */

const TABS = [
  { key: 'courses', href: '/dashboard', label: 'Courses', icon: BookOpen },
  { key: 'reminders', href: '/dashboard?view=reminders', label: 'Reminders', icon: BellRing },
  { key: 'certificates', href: '/dashboard/certificates', label: 'Certificates', icon: Award },
  { key: 'profile', href: '/dashboard/profile', label: 'Profile', icon: UserRound },
] as const;

const TITLES: [RegExp, string][] = [
  [/^\/dashboard\/certificates/, 'My certificates'],
  [/^\/dashboard\/profile/, 'Profile'],
  [/^\/dashboard\/lor/, 'Recommendation letter'],
  [/^\/dashboard\/invoices/, 'Invoices'],
  [/^\/dashboard\/support/, 'Help center'],
  [/^\/dashboard\/review/, 'Write a review'],
  [/^\/dashboard\/initiatives/, 'Welfare initiative'],
  [/^\/learn\/[^/]+\/exam/, 'Exam'],
  [/^\/learn\/[^/]+\/result/, 'Result'],
  [/^\/learn\/[^/]+\/live/, 'Live class'],
  [/^\/learn\/[^/]+\/watch/, 'Recording'],
  [/^\/learn\/[^/]+\/cards/, 'Flashcards'],
  [/^\/learn\//, 'Course'],
];

function activeTab(path: string, view: string | null) {
  if (path === '/dashboard') return view === 'reminders' ? 'reminders' : 'courses';
  if (path.startsWith('/learn/')) return 'courses';
  if (path.startsWith('/dashboard/certificates')) return 'certificates';
  if (path.startsWith('/dashboard/profile')) return 'profile';
  return '';
}

function TopBar({ active, path }: { active: string; path: string }) {
  const router = useRouter();
  const root = active !== '' && !path.startsWith('/learn/');
  const title = root ? TABS.find((t) => t.key === active)!.label : TITLES.find(([re]) => re.test(path))?.[1] ?? 'Al Midrar';
  return (
    <header className="app-only sticky top-0 z-30 flex h-14 items-center gap-1 bg-brand px-2 text-white shadow-sm select-none">
      {root ? (
        <span className="w-2" />
      ) : (
        <button
          type="button"
          aria-label="Back"
          onClick={() => (window.history.length > 1 ? router.back() : router.push('/dashboard'))}
          className="grid h-11 w-11 place-items-center rounded-full active:bg-white/20"
        >
          <ChevronLeft size={24} />
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight">{title}</h1>
    </header>
  );
}

function TabBar({ active }: { active: string }) {
  return (
    <nav
      aria-label="App"
      className="app-only fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] select-none"
    >
      {TABS.map(({ key, href, label, icon: Icon }) => {
        const on = key === active;
        return (
          <Link
            key={key}
            href={href}
            aria-current={on ? 'page' : undefined}
            className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${on ? 'text-brand-dark' : 'text-muted'}`}
          >
            <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${on ? 'bg-brand-soft' : ''}`}>
              <Icon size={20} strokeWidth={on ? 2.4 : 2} />
            </span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Bars() {
  const path = usePathname();
  const view = useSearchParams().get('view');
  const active = activeTab(path, view);
  // No tabs during a live class or an exam: the room or the paper gets the whole screen, and no stray tap leaves it.
  const focus = /^\/learn\/[^/]+\/(live|exam)\//.test(path);
  return (
    <>
      <TopBar active={active} path={path} />
      {!focus && <TabBar active={active} />}
    </>
  );
}

/**
 * Top bar and bottom tabs for the phone app. They read the URL, so they wait in their own Suspense;
 * meanwhile a plain bar of the same height holds the place, so nothing on the page moves.
 */
export function AppBars() {
  return (
    <Suspense fallback={<div className="app-only sticky top-0 z-30 h-14 bg-brand" />}>
      <Bars />
    </Suspense>
  );
}
