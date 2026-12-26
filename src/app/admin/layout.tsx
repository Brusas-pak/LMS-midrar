import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { logout } from '@/app/actions/auth';
import { requireUser } from '@/lib/auth';
import { MenuButton, MenuShade, SideNav, SideNavFallback } from '@/components/SideNav';
import { NextClass } from '@/components/NextClass';
import { PageMotion } from '@/components/PageMotion';
import { TopSearch } from './TopSearch';
import { MorningCheck } from './MorningCheck';
import { ThemeToggle } from '@/components/ThemeToggle';
import { BackButton } from '@/components/BackButton';
import { StaffAccountMenu } from '@/components/StaffAccountMenu';
import { SidebarToggle } from './SidebarToggle';
import { AppBars } from '@/components/AppBars';

/** The menu for this user's role (needs the session, so it streams in). */
async function RoleNav() {
  const user = await requireUser('admin', 'trainer');
  return <SideNav role={user.role === 'admin' ? 'admin' : 'trainer'} />;
}

/** The phone app's title bar and bottom tabs, by role (the pages check the role again). */
async function Bars() {
  const user = await requireUser('admin', 'trainer');
  return <AppBars role={user.role === 'admin' ? 'admin' : 'trainer'} />;
}

async function Next() {
  return <NextClass user={await requireUser('admin', 'trainer')} />;
}

async function Find() {
  return <TopSearch isAdmin={(await requireUser('admin', 'trainer')).role === 'admin'} />;
}

async function Who() {
  const user = await requireUser('admin', 'trainer');
  return (
    <div className="flex items-center gap-3">
      <ThemeToggle />
      <div className="hidden text-right sm:block">
        <p className="text-sm font-semibold leading-tight">{user.name}</p>
        <p className="text-xs capitalize text-muted">{user.role}</p>
      </div>
      <StaffAccountMenu id={user.id} name={user.name} email={user.email} photo={user.photo} role={user.role} />
    </div>
  );
}

export default function AdminLayout({ children }: LayoutProps<'/admin'>) {
  return (
    <div className="dash flex min-h-screen">
      {/* Computer: the header button slides the menu out to the left and back (kept in this browser). Phone: it slides over the page. */}
      <aside id="side-nav" className="side-nav site-only">
        <div className="mb-5 flex items-start justify-between gap-2">
          <Link href="/admin" className="flex min-w-0 items-center gap-2.5 px-2 pt-1">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white">
              <Image src="/logo.png" alt="" width={32} height={23} style={{ height: 'auto' }} />
            </span>
            <span>
              <span className="block text-sm font-bold tracking-tight">Al Midrar</span>
              <span className="block whitespace-nowrap text-xs text-white/60">Learning Management</span>
            </span>
          </Link>
          <SidebarToggle place="sidebar" />
        </div>
        <nav aria-label="Main">
          <Suspense fallback={<SideNavFallback role="trainer" />}>
            <RoleNav />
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
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={null}>
          <MorningCheck />
        </Suspense>
        <header className="site-only sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6">
          <MenuButton />
          <SidebarToggle place="header" />
          <BackButton />
          <Suspense fallback={null}>
            <Find />
          </Suspense>
          <div className="ml-auto flex items-center gap-3">
            <Suspense fallback={null}>
              <Who />
            </Suspense>
          </div>
        </header>
        <Suspense fallback={<div className="app-only h-14" />}>
          <Bars />
        </Suspense>
        <main className="app-main dash-main flex-1 p-4 sm:p-6">
          <Suspense fallback={null}>
            <PageMotion />
          </Suspense>
          {children}
        </main>
      </div>
    </div>
  );
}
