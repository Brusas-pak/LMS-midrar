import Link from 'next/link';
import { ChevronRight, FileText, LifeBuoy, LogOut, ReceiptText, Star } from 'lucide-react';
import { logout } from '@/app/actions/auth';
import { ThemeToggle } from './ThemeToggle';
import { TestPushRow } from './TestPushRow';

const LINKS = [
  { href: '/dashboard/lor', label: 'Recommendation letter', icon: FileText },
  { href: '/dashboard/invoices', label: 'Invoices', icon: ReceiptText },
  { href: '/dashboard/support', label: 'Help center', icon: LifeBuoy },
  { href: '/dashboard/review', label: 'Write a review', icon: Star },
];

const row = 'flex min-h-14 items-center gap-3 px-4 text-sm font-semibold active:bg-paper';

/** Phone app only: what the website keeps in the account menu, as a list on the Profile tab. */
export function AppMenu() {
  return (
    <div className="app-only card divide-y divide-line overflow-hidden">
      {LINKS.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} className={row}>
          <Icon size={19} className="shrink-0 text-brand" />
          <span className="flex-1">{label}</span>
          <ChevronRight size={18} className="text-muted" />
        </Link>
      ))}
      <TestPushRow className={row} />
      <div className={row}>
        <span className="flex-1">Dark mode</span>
        <ThemeToggle />
      </div>
      <form action={logout}>
        <button type="submit" className={`${row} w-full text-left text-red-600`}>
          <LogOut size={19} className="shrink-0" /> Log out
        </button>
      </form>
    </div>
  );
}
