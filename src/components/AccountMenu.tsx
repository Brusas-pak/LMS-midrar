'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Award, BookOpen, ChevronDown, LifeBuoy, LogOut, ReceiptText, Star, UserRound } from 'lucide-react';
import { logout } from '@/app/actions/auth';
import { UserAvatar } from './UserAvatar';

type Item = { href: string; label: string; icon: typeof BookOpen };

const STUDENT_LINKS: Item[] = [
  { href: '/dashboard', label: 'My courses', icon: BookOpen },
  { href: '/dashboard/profile', label: 'Profile', icon: UserRound },
  { href: '/dashboard/certificates', label: 'My certificates', icon: Award },
  { href: '/dashboard/invoices', label: 'Invoices', icon: ReceiptText },
  { href: '/dashboard/review', label: 'Write a review', icon: Star },
  { href: '/dashboard/support', label: 'Help center', icon: LifeBuoy },
];

/** Avatar button with the account menu (students by default; staff pass their own links); closes on a click outside or Esc. */
export function AccountMenu({ id, name, email, photo, sub, links = STUDENT_LINKS }: { id: number; name: string; email: string; photo: string | null; sub?: string; links?: Item[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-1.5 rounded-full border border-line py-1 pl-1 pr-2 transition hover:border-brand">
        <UserAvatar id={id} name={name} photo={photo} className="h-8 w-8 text-xs" />
        <ChevronDown size={15} className={`text-muted transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>
      <div
        role="menu"
        className={`absolute right-0 top-full z-40 mt-2 w-64 origin-top-right rounded-2xl border border-line bg-surface p-2 shadow-2xl shadow-black/10 transition duration-200 ${open ? 'visible scale-100 opacity-100' : 'invisible scale-95 opacity-0'}`}
      >
        <div className="flex items-center gap-3 border-b border-line px-3 pb-3 pt-1">
          <UserAvatar id={id} name={name} photo={photo} className="h-10 w-10 text-sm" />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{name}</span>
            <span className="block truncate text-xs text-muted">{sub ?? email}</span>
          </span>
        </div>
        <div className="py-1" onClick={() => setOpen(false)}>
          {links.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} role="menuitem" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium hover:bg-paper hover:text-brand-dark">
              <Icon size={16} className="text-muted" /> {label}
            </Link>
          ))}
        </div>
        <form action={logout} className="border-t border-line pt-1">
          <button role="menuitem" className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50">
            <LogOut size={16} /> Logout
          </button>
        </form>
      </div>
    </div>
  );
}
