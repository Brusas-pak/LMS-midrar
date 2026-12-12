'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, HeartHandshake, Users } from 'lucide-react';

const ITEMS = [
  { href: '/admin/courses', label: 'Course Management', icon: BookOpen, also: '/admin/batches' },
  { href: '/admin/users', label: 'Users', icon: Users, also: '' },
  { href: '/admin/initiatives', label: 'Welfare Initiatives', icon: HeartHandshake, also: '' },
];

function Items({ path }: { path: string }) {
  return (
    <>
      {ITEMS.map(({ href, label, icon: Icon, also }) => {
        const active = path === href || path.startsWith(href + '/') || (!!also && path.startsWith(also));
        return (
          <Link
            key={href}
            href={href}
            className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
              active ? 'bg-brand-soft text-brand-dark' : 'text-ink hover:bg-paper'
            }`}
          >
            <Icon size={18} />
            {label}
          </Link>
        );
      })}
    </>
  );
}

/** Nav with the current page highlighted (needs the URL, so it streams in). */
export function Nav() {
  return <Items path={usePathname()} />;
}

/** Same links without highlight, shown until the URL is known. */
export function NavFallback() {
  return <Items path="" />;
}
