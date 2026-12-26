import { Suspense, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { BellRing, LogOut } from 'lucide-react';
import { SidebarToggle } from '@/app/admin/SidebarToggle';
import { MenuButton, MenuShade, SideNav, SideNavFallback } from './SideNav';
import { NextClass } from './NextClass';
import { PageMotion } from './PageMotion';
import { getCurrentUser } from '@/lib/auth';
import { logout } from '@/app/actions/auth';
import { ThemeToggle } from './ThemeToggle';
import { AccountMenu } from './AccountMenu';
import { BackButton } from './BackButton';
import { AppBars } from './AppBars';
import { AppPush } from './AppPush';
import { BellCount } from './waiting';

async function Account() {
  const user = await getCurrentUser();
  if (!user) return null;
  return <AccountMenu id={user.id} name={user.name} email={user.email} photo={user.photo} />;
}

async function Next() {
  const user = await getCurrentUser();
  return user?.role === 'student' ? <NextClass user={user} /> : null;
}

/** Menu, header and page frame for the student side. `focus` (an exam): no menu, the paper gets the whole width. */
export function StudentShell({ children, focus = false }: { children: ReactNode; focus?: boolean }) {
  return (
    <div className="dash flex min-h-screen">
      {!focus && (
        <>
          <aside id="side-nav" className="side-nav site-only">
            <div className="mb-5 flex items-start justify-between gap-2">
              <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 px-2 pt-1">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white">
                  <Image src="/logo.png" alt="" width={32} height={23} style={{ height: 'auto' }} />
                </span>
                <span>
                  <span className="block text-sm font-bold tracking-tight">Al Midrar</span>
                  <span className="block text-xs text-white/60">Student</span>
                </span>
              </Link>
              <SidebarToggle place="sidebar" />
            </div>
            <nav aria-label="Main">
              <Suspense fallback={<SideNavFallback role="student" />}>
                <SideNav role="student" />
              </Suspense>
            </nav>
            <div className="mt-auto space-y-2 pt-5">
              <Suspense fallback={null}>
                <Next />
              </Suspense>
              <form action={logout}>
                <button className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-white/65 transition hover:bg-white/5 hover:text-white">
                  <LogOut size={18} /> Sign out
                </button>
              </form>
            </div>
          </aside>
          <MenuShade />
        </>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="site-only sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6">
          {focus ? (
            <Link href="/dashboard" className="flex items-center gap-2">
              <Image className="logo-img" src="/logo.png" alt="Al Midrar LMS" width={44} height={31} style={{ height: 'auto' }} />
            </Link>
          ) : (
            <>
              <MenuButton />
              <SidebarToggle place="header" />
            </>
          )}
          <BackButton />
          <div className="ml-auto flex items-center gap-3">
            <Link href="/dashboard?view=reminders" aria-label="Reminders" title="Reminders" className="relative grid h-10 w-10 place-items-center rounded-full bg-paper transition hover:text-brand-dark">
              <BellRing size={18} />
              <BellCount />
            </Link>
            <ThemeToggle />
            <Suspense fallback={<span className="h-10 w-16" />}>
              <Account />
            </Suspense>
          </div>
        </header>
        <AppBars />
        <AppPush />
        <main className="app-main dash-main mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 xl:px-8">
          <Suspense fallback={null}>
            <PageMotion />
          </Suspense>
          {children}
        </main>
      </div>
    </div>
  );
}
