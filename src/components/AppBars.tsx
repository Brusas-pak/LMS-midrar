'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { BellRing, BookOpen, ChevronLeft, House, UserRound } from 'lucide-react';
import { useWaiting } from './waiting';

/*
 * Phone app chrome: shown only when <html data-app> is set (inside our Android/iPhone app or an
 * installed web app, see the first script in app/layout.tsx). The website never shows it.
 */

const TABS = [
  { key: 'home', href: '/dashboard', label: 'Home', icon: House },
  { key: 'courses', href: '/dashboard?view=courses', label: 'Courses', icon: BookOpen },
  { key: 'reminders', href: '/dashboard?view=reminders', label: 'Reminders', icon: BellRing },
  { key: 'profile', href: '/dashboard/profile', label: 'Profile', icon: UserRound },
] as const;

const TITLES: [RegExp, string][] = [
  [/^\/dashboard\/certificates/, 'Certificates'],
  [/^\/dashboard\/profile\/edit/, 'Edit profile'],
  [/^\/dashboard\/profile\/password/, 'Password'],
  [/^\/dashboard\/profile\/card/, 'Attendance code'],
  [/^\/dashboard\/lor/, 'Recommendation letter'],
  [/^\/dashboard\/invoices/, 'Invoices'],
  [/^\/dashboard\/support\/new/, 'New ticket'],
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
  if (path === '/dashboard') return view === 'reminders' ? 'reminders' : view === 'courses' || view === 'explore' ? 'courses' : 'home';
  if (path.startsWith('/learn/') || path.startsWith('/dashboard/initiatives')) return 'courses';
  return 'profile';
}

/** Where Back goes when this is the first page opened (a tapped notification). */
function parentOf(path: string) {
  const learn = /^(\/learn\/[^/]+)\/./.exec(path);
  if (learn) return learn[1];
  if (path.startsWith('/learn/')) return '/dashboard?view=courses';
  if (/^\/dashboard\/(support|invoices)\/./.test(path)) return path.replace(/\/[^/]+$/, '');
  return path.startsWith('/dashboard/initiatives') ? '/dashboard?view=explore' : '/dashboard/profile';
}

function TopBar({ active, path }: { active: string; path: string }) {
  const router = useRouter();
  // Home has its own greeting on top.
  if (active === 'home') return null;
  if (path === '/dashboard' || path === '/dashboard/profile')
    return (
      <header className="app-only flex min-h-16 items-center px-4 pt-2 select-none">
        <h1 className="text-[1.625rem] font-bold leading-tight tracking-tight">{TABS.find((t) => t.key === active)!.label}</h1>
      </header>
    );
  return (
    <header className="app-only sticky top-0 z-30 flex h-14 items-center gap-2.5 bg-paper px-3 select-none">
      <button
        type="button"
        aria-label="Back"
        onClick={() => (window.history.length > 1 ? router.back() : router.push(parentOf(path)))}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface active:bg-paper"
      >
        <ChevronLeft size={22} />
      </button>
      <p className="min-w-0 flex-1 truncate text-[17px] font-bold tracking-tight">{TITLES.find(([re]) => re.test(path))?.[1] ?? 'Al Midrar'}</p>
    </header>
  );
}

function TabBar({ active }: { active: string }) {
  const waiting = useWaiting();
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
            className={`flex h-16 flex-col items-center justify-center gap-1 text-[11.5px] font-semibold transition-colors ${on ? 'text-ink' : 'text-muted'}`}
          >
            <span className={`relative grid h-7 w-[3.25rem] place-items-center rounded-full transition-colors ${on ? 'bg-brand text-night' : ''}`}>
              <Icon size={20} strokeWidth={on ? 2.4 : 2} />
              {key === 'reminders' && waiting > 0 && (
                <span className="absolute -top-1 right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#c02626] px-1 text-[10.5px] font-bold tabular-nums text-white">
                  {waiting > 9 ? '9+' : waiting}
                  <span className="sr-only"> waiting</span>
                </span>
              )}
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
 * meanwhile an empty bar of the same height holds the place, so nothing on the page moves.
 */
export function AppBars() {
  return (
    <Suspense fallback={<div className="app-only h-14" />}>
      <Bars />
    </Suspense>
  );
}
