'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { BellRing, BookOpen, CalendarClock, ChevronLeft, ClipboardCheck, House, Menu, UserPlus, UserRound, Users } from 'lucide-react';
import { parentOf } from './AppBack';
import { useWaiting } from './waiting';

/*
 * Phone app chrome: shown only when <html data-app> is set (inside our Android/iPhone app or an
 * installed web app, see the first script in app/layout.tsx). The website never shows it.
 */

export type AppRole = 'student' | 'trainer' | 'admin';
type Tab = { key: string; href: string; label: string; icon: typeof House; title?: string; badge?: true };

const TABS: Record<AppRole, Tab[]> = { student: [
  { key: 'home', href: '/dashboard', label: 'Home', icon: House },
  { key: 'courses', href: '/dashboard?view=courses', label: 'Courses', icon: BookOpen },
  { key: 'reminders', href: '/dashboard?view=reminders', label: 'Reminders', icon: BellRing, badge: true },
  { key: 'profile', href: '/dashboard/profile', label: 'Profile', icon: UserRound },
], trainer: [
  { key: 'home', href: '/admin', label: 'Today', icon: House },
  { key: 'courses', href: '/admin/courses', label: 'My batches', icon: BookOpen },
  { key: 'results', href: '/admin/results', label: 'Results', icon: ClipboardCheck },
  { key: 'profile', href: '/admin/profile', label: 'Profile', icon: UserRound },
], admin: [
  { key: 'home', href: '/admin', label: 'Overview', icon: House },
  { key: 'schedule', href: '/admin/schedule', label: 'Schedule', icon: CalendarClock, title: 'Daily schedule' },
  { key: 'users', href: '/admin/users', label: 'Users', icon: Users },
  { key: 'courses', href: '/admin/courses', label: 'Courses', icon: BookOpen },
  { key: 'more', href: '/admin/more', label: 'More', icon: Menu, badge: true },
] };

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
  [/^\/admin\/waiting/, 'Waiting for you'],
  [/^\/admin\/users\/new/, 'Add users'],
  [/^\/admin\/users\//, 'User'],
  [/^\/admin\/batches\/[^/]+\/results/, 'Results'],
  [/^\/admin\/batches\/[^/]+\/report/, 'Activity report'],
  [/^\/admin\/batches\/[^/]+\/cards/, 'Flashcards'],
  [/^\/admin\/batches\/[^/]+\/live/, 'Live class'],
  [/^\/admin\/batches\//, 'Batch'],
  [/^\/admin\/exams\/[^/]+\/marking/, 'Mark papers'],
  [/^\/admin\/exams\//, 'Exam'],
  [/^\/admin\/attendance/, 'QR attendance'],
  [/^\/admin\/results/, 'Results'],
  [/^\/admin\/certificates\/requests/, 'Printed copy'],
  [/^\/admin\/certificates\/./, 'Certificate design'],
  [/^\/admin\/certificates/, 'Certificates'],
  [/^\/admin\/lor\/letters/, 'Letter designs'],
  [/^\/admin\/lor\/coordinators/, 'Coordinators'],
  [/^\/admin\/lor\/./, 'LoR request'],
  [/^\/admin\/lor/, 'LoR requests'],
  [/^\/admin\/invoices\/./, 'Invoice'],
  [/^\/admin\/invoices/, 'Invoices'],
  [/^\/admin\/support\/./, 'Support ticket'],
  [/^\/admin\/support/, 'Support tickets'],
  [/^\/admin\/website/, 'Website'],
  [/^\/admin\/settings/, 'System settings'],
  [/^\/admin\/zoom/, 'Zoom accounts'],
  [/^\/admin\/find/, 'Find by ID'],
  [/^\/admin\/profile\/password/, 'Password'],
  [/^\/admin\/profile\/two-step/, 'Two-step sign-in'],
  [/^\/admin\/help/, 'Help'],
  [/^\/admin\/profile/, 'My profile'],
];

function activeTab(role: AppRole, path: string, view: string | null) {
  if (role === 'student') {
    if (path === '/dashboard') return view === 'reminders' ? 'reminders' : view === 'courses' || view === 'explore' ? 'courses' : 'home';
    if (path.startsWith('/learn/') || path.startsWith('/dashboard/initiatives')) return 'courses';
    return 'profile';
  }
  if (path === '/admin' || path === '/admin/waiting') return 'home';
  if (/^\/admin\/exams\/[^/]+\/marking/.test(path)) return role === 'trainer' ? 'results' : 'courses';
  if (/^\/admin\/(courses|batches|exams)/.test(path)) return 'courses';
  if (role === 'trainer') return path.startsWith('/admin/results') ? 'results' : 'profile';
  return path.startsWith('/admin/schedule') ? 'schedule' : path.startsWith('/admin/users') ? 'users' : 'more';
}

function TopBar({ role, active, path }: { role: AppRole; active: string; path: string }) {
  const router = useRouter();
  const tab = TABS[role].find((t) => t.key === active)!;
  // The first tab has its own greeting on top.
  if (path === '/admin' || (path === '/dashboard' && active === 'home')) return null;
  if (path === tab.href.split('?')[0])
    return (
      <header className="app-only flex min-h-16 items-center justify-between gap-3 px-4 pt-2 select-none">
        <h1 className="text-[1.625rem] font-bold leading-tight tracking-tight">{tab.title ?? tab.label}</h1>
        {path === '/admin/users' && <Link href="/admin/users/new" className="btn-primary min-h-11"><UserPlus size={18} /> Add</Link>}
      </header>
    );
  return (
    <header className="app-only sticky top-0 z-30 flex h-14 items-center gap-2.5 bg-paper px-3 select-none">
      <button
        type="button"
        aria-label="Back"
        onClick={() => (window.history.length > 1 ? router.back() : router.push(parentOf(path, role === 'student' ? undefined : role)))}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface active:bg-paper"
      >
        <ChevronLeft size={22} />
      </button>
      <p className="min-w-0 flex-1 truncate text-[17px] font-bold tracking-tight">{TITLES.find(([re]) => re.test(path))?.[1] ?? 'Al Midrar'}</p>
    </header>
  );
}

function TabBar({ role, active }: { role: AppRole; active: string }) {
  const waiting = useWaiting();
  return (
    <nav
      aria-label="App"
      className="app-only fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] select-none"
    >
      {TABS[role].map(({ key, href, label, icon: Icon, badge }) => {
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
              {badge && waiting > 0 && (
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

function Bars({ role }: { role: AppRole }) {
  const path = usePathname();
  const view = useSearchParams().get('view');
  const active = activeTab(role, path, view);
  // No tabs during a live class or an exam: the room or the paper gets the whole screen, and no stray tap leaves it.
  const focus = /^\/(learn|admin\/batches)\/[^/]+\/(live|exam)\//.test(path);
  return (
    <>
      <TopBar role={role} active={active} path={path} />
      {!focus && <TabBar role={role} active={active} />}
    </>
  );
}

/**
 * Top bar and bottom tabs for the phone app. They read the URL, so they wait in their own Suspense;
 * meanwhile an empty bar of the same height holds the place, so nothing on the page moves.
 */
export function AppBars({ role = 'student' }: { role?: AppRole }) {
  return (
    <Suspense fallback={<div className="app-only h-14" />}>
      <Bars role={role} />
    </Suspense>
  );
}
