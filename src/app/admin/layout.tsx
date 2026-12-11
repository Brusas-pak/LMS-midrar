import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { logout } from '@/app/actions/auth';
import { requireUser } from '@/lib/auth';
import { Nav, NavFallback } from './NavLink';

async function Who() {
  const user = await requireUser('admin', 'trainer');
  return (
    <div className="text-right">
      <p className="text-sm font-semibold">{user.name}</p>
      <p className="text-xs capitalize text-muted">{user.role}</p>
    </div>
  );
}

export default function AdminLayout({ children }: LayoutProps<'/admin'>) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-white p-4 md:flex">
        <Link href="/admin/courses" className="mb-6 flex items-center gap-2 px-2">
          <Image src="/logo.png" alt="" width={44} height={31} style={{ height: "auto" }} />
          <span className="text-sm font-bold tracking-tight">Al Midrar LMS</span>
        </Link>
        <nav className="flex flex-1 flex-col gap-1">
          <Suspense fallback={<NavFallback />}>
            <Nav />
          </Suspense>
        </nav>
        <form action={logout}>
          <button className="btn-ghost w-full justify-start">
            <LogOut size={16} /> Sign out
          </button>
        </form>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-end border-b border-line bg-white px-6">
          <Suspense fallback={null}>
            <Who />
          </Suspense>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
