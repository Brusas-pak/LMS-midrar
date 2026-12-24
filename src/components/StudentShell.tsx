import { Suspense, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { logout } from '@/app/actions/auth';
import { ThemeToggle } from './ThemeToggle';
import { AccountMenu } from './AccountMenu';
import { BackButton } from './BackButton';
import { AppBars } from './AppBars';
import { AppPush } from './AppPush';

async function Account() {
  const user = await getCurrentUser();
  if (!user) return null;
  return <AccountMenu id={user.id} name={user.name} email={user.email} photo={user.photo} />;
}

/** Header and page frame for the student side. */
export function StudentShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="site-only sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-surface/85 px-4 backdrop-blur sm:px-6">
        <Link href="/dashboard" className="flex items-center gap-2">
          <Image className="logo-img" src="/logo.png" alt="" width={44} height={31} style={{ height: 'auto' }} />
          <span className="hidden text-sm font-bold tracking-tight sm:inline">Al Midrar LMS</span>
        </Link>
        <BackButton className="ml-3 mr-auto" />
        <div className="flex items-center gap-2">
          <Link href="/dashboard" className="hidden text-sm font-semibold underline-offset-4 hover:text-brand-dark hover:underline sm:block">My courses</Link>
          <ThemeToggle />
          <Suspense
            fallback={
              <form action={logout}>
                <button className="btn-ghost"><LogOut size={16} /></button>
              </form>
            }
          >
            <Account />
          </Suspense>
        </div>
      </header>
      <AppBars />
      <AppPush />
      <main className="app-main mx-auto max-w-[1440px] p-4 sm:p-6 xl:px-10">{children}</main>
    </div>
  );
}
