import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { logout } from '@/app/actions/auth';
import { requireUser } from '@/lib/auth';
import { Nav, NavFallback } from './NavLink';
import { ThemeToggle } from '@/components/ThemeToggle';
import { BackButton } from '@/components/BackButton';

/** The menu for this user's role (needs the session, so it streams in). */
async function RoleNav({ compact }: { compact?: boolean }) {
  const user = await requireUser('admin', 'trainer');
  return <Nav compact={compact} isAdmin={user.role === 'admin'} />;
}

async function Who() {
  const user = await requireUser('admin', 'trainer');
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <div className="flex items-center gap-3">
      <ThemeToggle />
      <div className="text-right">
        <p className="text-sm font-semibold leading-tight">{user.name}</p>
        <p className="text-xs capitalize text-muted">{user.role}</p>
      </div>
      <span className="grid h-9 w-9 place-items-center rounded-full bg-brand text-sm font-bold text-white">{initials}</span>
    </div>
  );
}

export default function AdminLayout({ children }: LayoutProps<'/admin'>) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-night p-4 text-white md:flex">
        <Link href="/admin" className="mb-8 flex items-center gap-2.5 px-2 pt-1">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white">
            <Image src="/logo.png" alt="" width={32} height={23} style={{ height: 'auto' }} />
          </span>
          <span>
            <span className="block text-sm font-bold tracking-tight">Al Midrar</span>
            <span className="block text-xs text-white/50">Learning Management</span>
          </span>
        </Link>
        <nav className="flex flex-1 flex-col gap-1">
          <Suspense fallback={<NavFallback />}>
            <RoleNav />
          </Suspense>
        </nav>
        <form action={logout}>
          <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/60 transition hover:bg-white/5 hover:text-white">
            <LogOut size={18} /> Sign out
          </button>
        </form>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-line bg-surface/85 backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Link href="/admin" className="flex items-center gap-2 md:hidden">
                <Image className="logo-img" src="/logo.png" alt="" width={36} height={25} style={{ height: 'auto' }} />
              </Link>
              <BackButton />
              <span className="hidden text-sm text-muted md:block">Staff panel</span>
            </div>
            <div className="flex items-center gap-3">
              <Suspense fallback={null}>
                <Who />
              </Suspense>
              <form action={logout} className="md:hidden">
                <button className="rounded-lg p-2 text-muted hover:bg-paper" title="Sign out">
                  <LogOut size={18} />
                </button>
              </form>
            </div>
          </div>
          {/* Phones: the sidebar becomes a scrolling strip */}
          <nav className="flex gap-2 overflow-x-auto bg-night px-4 py-2 [scrollbar-width:none] md:hidden">
            <Suspense fallback={<NavFallback compact />}>
              <RoleNav compact />
            </Suspense>
          </nav>
        </header>
        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
