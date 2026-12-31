'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Award, BellRing, BookOpen, CalendarClock, CircleHelp, ClipboardList, FileSignature, Globe, LayoutDashboard, NotebookPen, LifeBuoy, Menu, QrCode, ReceiptText, Settings, UserRound, Users } from 'lucide-react';

type Item = { href: string; label: string; icon: typeof Award; exact?: boolean; also?: string[]; view?: string };
export type NavRole = 'admin' | 'trainer' | 'student';

const ADMIN: Item[] = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/admin/courses', label: 'Course Management', icon: BookOpen, also: ['/admin/batches', '/admin/exams'] },
  { href: '/admin/schedule', label: 'Daily schedule', icon: CalendarClock },
  { href: '/admin/users', label: 'Users', icon: Users },
  { href: '/admin/attendance', label: 'QR attendance', icon: QrCode },
  { href: '/admin/results', label: 'Results', icon: ClipboardList },
  { href: '/admin/certificates', label: 'Certificates', icon: Award },
  { href: '/admin/lor', label: 'LoR requests', icon: FileSignature },
  { href: '/admin/invoices', label: 'Invoices', icon: ReceiptText },
  { href: '/admin/support', label: 'Support Tickets', icon: LifeBuoy },
  { href: '/admin/website', label: 'Website', icon: Globe },
  { href: '/admin/settings', label: 'System settings', icon: Settings, also: ['/admin/zoom'] },
  { href: '/admin/help', label: 'Help', icon: CircleHelp },
];
// Trainers see only what they use: overview, their courses and results. The pages check the role too.
const TRAINER: Item[] = [
  ADMIN[0],
  { ...ADMIN[1], label: 'My courses' },
  ADMIN[4],
  ADMIN[5],
  ADMIN[ADMIN.length - 1],
];
const STUDENT: Item[] = [
  { href: '/dashboard', label: 'My courses', icon: BookOpen, exact: true, also: ['/learn'] },
  { href: '/dashboard?view=reminders', label: 'Reminders', icon: BellRing, view: 'reminders' },
  { href: '/dashboard/notes', label: 'My notes', icon: NotebookPen },
  { href: '/dashboard/certificates', label: 'Certificates', icon: Award },
  { href: '/dashboard/lor', label: 'LoR letters', icon: FileSignature },
  { href: '/dashboard/invoices', label: 'Invoices', icon: ReceiptText },
  { href: '/dashboard/support', label: 'Help center', icon: LifeBuoy },
  { href: '/dashboard/profile', label: 'Profile', icon: UserRound },
];
const MENU = { admin: ADMIN, trainer: TRAINER, student: STUDENT };

function Items({ role, path, view }: { role: NavRole; path: string; view: string | null }) {
  const items = MENU[role];
  const on = items.findIndex((i) => {
    if (i.view) return path === '/dashboard' && view === i.view;
    if (path === '/dashboard' && view === 'reminders') return false;
    return (i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`)) || !!i.also?.some((a) => path === a || path.startsWith(`${a}/`));
  });
  return (
    <div className="relative">
      {/* One highlight that slides to the page you are on. */}
      <span aria-hidden className="nav-mark" style={{ '--at': on, opacity: on < 0 ? 0 : 1 } as React.CSSProperties} />
      {items.map(({ href, label, icon: Icon }, i) => (
        <Link
          key={href}
          href={href}
          aria-current={i === on ? 'page' : undefined}
          className={`relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors ${i === on ? 'font-semibold text-white' : 'font-medium text-white/65 hover:text-white'}`}
        >
          <Icon size={18} className={`shrink-0 ${i === on ? 'text-brand' : ''}`} />
          <span className="truncate">{label}</span>
        </Link>
      ))}
    </div>
  );
}

const closeMenu = () => delete document.documentElement.dataset.menu;

/** The menu with the current page highlighted (it needs the URL, so it streams in). Going to a page closes it on phones. */
export function SideNav({ role }: { role: NavRole }) {
  const path = usePathname();
  const view = useSearchParams().get('view');
  useEffect(() => {
    closeMenu();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && closeMenu();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [path, view]);
  return <Items role={role} path={path} view={view} />;
}

/** The same links without a highlight, until the URL is known. */
export function SideNavFallback({ role }: { role: NavRole }) {
  return <Items role={role} path="" view={null} />;
}

/** Phones: opens the menu, which slides in from the left. */
export function MenuButton() {
  return (
    <button
      type="button"
      onClick={() => (document.documentElement.dataset.menu = 'open')}
      aria-label="Open the menu"
      aria-controls="side-nav"
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-paper transition active:scale-95 md:hidden"
    >
      <Menu size={19} />
    </button>
  );
}

/** The dark layer behind the open menu on phones; a tap closes it. */
export function MenuShade() {
  return <button type="button" tabIndex={-1} aria-label="Close the menu" onClick={closeMenu} className="menu-shade md:hidden" />;
}
