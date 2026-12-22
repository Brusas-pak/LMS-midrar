'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Award, BookOpen, CalendarClock, ClipboardList, FileSignature, Globe, LayoutDashboard, LifeBuoy, QrCode, ReceiptText, Settings, Users } from 'lucide-react';

const ITEMS = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true, also: '', admin: false },
  { href: '/admin/courses', label: 'Course Management', icon: BookOpen, exact: false, also: '/admin/batches', admin: false },
  { href: '/admin/schedule', label: 'Daily schedule', icon: CalendarClock, exact: false, also: '', admin: true },
  { href: '/admin/users', label: 'Users', icon: Users, exact: false, also: '', admin: true },
  { href: '/admin/attendance', label: 'QR attendance', icon: QrCode, exact: false, also: '', admin: false },
  { href: '/admin/results', label: 'Results', icon: ClipboardList, exact: false, also: '', admin: false },
  { href: '/admin/certificates', label: 'Certificates', icon: Award, exact: false, also: '', admin: true },
  { href: '/admin/lor', label: 'LoR requests', icon: FileSignature, exact: false, also: '', admin: true },
  { href: '/admin/invoices', label: 'Invoices', icon: ReceiptText, exact: false, also: '', admin: true },
  { href: '/admin/support', label: 'Support Tickets', icon: LifeBuoy, exact: false, also: '', admin: true },
  { href: '/admin/website', label: 'Website', icon: Globe, exact: false, also: '', admin: true },
  { href: '/admin/settings', label: 'System settings', icon: Settings, exact: false, also: '', admin: true },
];

// Trainers see only what they use: overview, their courses and results. The pages check the role too.
function Items({ path, compact, isAdmin }: { path: string; compact?: boolean; isAdmin: boolean }) {
  return (
    <>
      {ITEMS.filter((i) => isAdmin || !i.admin).map(({ href, label: name, icon: Icon, exact, also }) => {
        // Trainers teach, they do not manage courses.
        const label = !isAdmin && href === '/admin/courses' ? 'My courses' : name;
        const active = exact ? path === href : path === href || path.startsWith(href + '/') || (!!also && path.startsWith(also));
        return compact ? (
          <Link
            key={href}
            href={href}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              active ? 'bg-brand text-white' : 'bg-white/10 text-white/80'
            }`}
          >
            <Icon size={14} /> {label}
          </Link>
        ) : (
          <Link
            key={href}
            href={href}
            className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              active ? 'bg-white/10 text-white' : 'text-white/60 hover:bg-white/5 hover:text-white'
            }`}
          >
            <span className={`absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-brand transition ${active ? 'opacity-100' : 'opacity-0'}`} />
            <Icon size={18} className={active ? 'text-brand' : ''} />
            {label}
          </Link>
        );
      })}
    </>
  );
}

/** Nav with the current page highlighted (needs the URL, so it streams in). */
export function Nav({ compact, isAdmin }: { compact?: boolean; isAdmin: boolean }) {
  return <Items path={usePathname()} compact={compact} isAdmin={isAdmin} />;
}

/** Same links without highlight, shown until the URL is known. */
export function NavFallback({ compact }: { compact?: boolean }) {
  return <Items path="" compact={compact} isAdmin={false} />;
}
