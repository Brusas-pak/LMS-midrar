import Link from 'next/link';
import { Award, ChevronRight, FileSignature, LifeBuoy, Lock, LogOut, Moon, QrCode, ReceiptText, Star, UserRound } from 'lucide-react';
import { logout } from '@/app/actions/auth';
import type { CurrentUser } from '@/lib/auth';
import { queryOne } from '@/lib/db';
import { ThemeToggle } from '@/components/ThemeToggle';
import { TestPushRow } from '@/components/TestPushRow';
import { UserAvatar } from '@/components/UserAvatar';

type Item = { href: string; label: string; text: string; icon: typeof Award; tone: string };

function Rows({ items, children }: { items: Item[]; children?: React.ReactNode }) {
  return (
    <div className="card divide-y divide-line overflow-hidden">
      {items.map(({ href, label, text, icon: Icon, tone }) => (
        <Link key={href} href={href} className="ap-row">
          <span className={`ap-ic ${tone}`}><Icon size={20} /></span>
          <span className="ap-text"><b>{label}</b><small>{text}</small></span>
          <ChevronRight size={18} />
        </Link>
      ))}
      {children}
    </div>
  );
}

/** The phone app's Profile tab: short lists; the attendance code and the forms open on their own pages. */
export async function AppProfile({ user, since }: { user: CurrentUser; since: string }) {
  const c = await queryOne<{ n: string }>('SELECT count(*) AS n FROM certificates WHERE user_id = $1 AND NOT revoked', [user.id]);
  const n = Number(c?.n ?? 0);
  const plain = 'bg-paper text-ink';
  return (
    <div className="app-only stack">
      <section className="card flex items-center gap-3.5 p-4">
        <UserAvatar id={user.id} name={user.name} photo={user.photo} className="h-[3.75rem] w-[3.75rem] text-xl" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-left text-[17px] font-bold tracking-tight" dir="auto">{user.name}</p>
          <p className="text-[13px] text-muted">Student since {since}</p>
        </div>
        <Link href="/dashboard/profile/card" aria-label="Show my attendance code" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand text-night"><QrCode size={21} /></Link>
      </section>

      <h2 className="ap-h">My documents</h2>
      <Rows
        items={[
          { href: '/dashboard/certificates', label: 'Certificates', text: n ? `${n} ready` : 'None yet', icon: Award, tone: 'ap-soft' },
          { href: '/dashboard/lor', label: 'Recommendation letter', text: 'Ask for one, or see your letter', icon: FileSignature, tone: 'bg-blue-50 text-blue-700' },
          { href: '/dashboard/invoices', label: 'Invoices', text: 'Fees and receipts', icon: ReceiptText, tone: 'bg-emerald-50 text-emerald-700' },
        ]}
      />

      <h2 className="ap-h">Settings</h2>
      <Rows
        items={[
          { href: '/dashboard/profile/edit', label: 'Edit profile', text: 'Photo, name, WhatsApp, city', icon: UserRound, tone: plain },
          { href: '/dashboard/profile/password', label: 'Password', text: 'Ask for a new one', icon: Lock, tone: plain },
        ]}
      >
        <TestPushRow />
        <div className="ap-row"><span className={`ap-ic ${plain}`}><Moon size={20} /></span><span className="ap-text"><b>Dark mode</b></span><ThemeToggle /></div>
      </Rows>

      <h2 className="ap-h">Help</h2>
      <Rows
        items={[
          { href: '/dashboard/support', label: 'Help center', text: 'Ask Al Midrar', icon: LifeBuoy, tone: plain },
          { href: '/dashboard/review', label: 'Write a review', text: 'Share how your course was', icon: Star, tone: plain },
        ]}
      />

      <form action={logout} className="mt-4">
        <button type="submit" className="btn-ghost min-h-12 w-full justify-center border border-line bg-surface text-red-700"><LogOut size={18} /> Log out</button>
      </form>
    </div>
  );
}
