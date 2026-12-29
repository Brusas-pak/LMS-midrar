import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { PhotoPicker } from '@/components/PhotoPicker';
import { CircleHelp, Lock, LogOut, Moon, QrCode, ShieldCheck } from 'lucide-react';
import { logout } from '@/app/actions/auth';
import { MenuRows } from '@/components/MenuRows';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PasswordForm } from './PasswordForm';
import { TwoStepCard } from './TwoStepCard';

export const metadata = { title: 'My profile' };

async function Me() {
  const user = await requireUser('admin', 'trainer');
  const plain = 'bg-paper text-ink';
  return (
    <div className="grid gap-4 sm:gap-6 lg:grid-cols-[320px_1fr]">
      <section className="card h-fit p-6 text-center">
        <PhotoPicker id={user.id} name={user.name} photo={user.photo} />
        <h1 className="mt-3 text-xl font-bold tracking-tight">{user.name}</h1>
        <p className="text-sm capitalize text-muted">{user.role}</p>
        <p className="mt-1 truncate text-sm text-muted">{user.email}</p>
      </section>
      <div className="site-only space-y-4 sm:space-y-6"><TwoStepCard userId={user.id} /><PasswordForm /></div>
      <div className="app-only space-y-4">
        <MenuRows
          items={[
            ...(user.role === 'trainer' ? [{ href: '/admin/attendance', label: 'QR attendance', text: 'Scan a student’s code', icon: QrCode, tone: 'bg-blue-50 text-blue-700' }] : []),
            { href: '/admin/profile/password', label: 'Password', text: 'Change it here', icon: Lock, tone: plain },
            { href: '/admin/profile/two-step', label: 'Two-step sign-in', text: 'A code from your phone', icon: ShieldCheck, tone: plain },
            { href: '/admin/help', label: 'Help', text: 'How two-step sign-in works', icon: CircleHelp, tone: plain },
          ]}
        >
          <div className="ap-row"><span className={`ap-ic ${plain}`}><Moon size={20} /></span><span className="ap-text"><b>Dark mode</b></span><ThemeToggle /></div>
        </MenuRows>
        <form action={logout}>
          <button type="submit" className="btn-ghost min-h-12 w-full justify-center border border-line bg-surface text-red-700"><LogOut size={18} /> Log out</button>
        </form>
      </div>
    </div>
  );
}

export default function AdminProfile() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="site-only mb-5 text-xl font-bold tracking-tight">My profile</h1>
      <Suspense fallback={<Skeleton shape="profile" />}>
        <Me />
      </Suspense>
    </div>
  );
}
