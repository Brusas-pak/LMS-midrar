'use client';

import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';

/** The search box in the top bar (and in the phone app's More tab): an ID (B-43, C-425) opens what it belongs to; anything else looks in Users (admins). */
export function TopSearch({ isAdmin, focus = false, className = 'hidden min-w-0 flex-1 sm:block sm:max-w-sm' }: { isAdmin: boolean; focus?: boolean; className?: string }) {
  const router = useRouter();
  return (
    <form
      role="search"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const q = String(new FormData(e.currentTarget).get('q') ?? '').trim().slice(0, 80);
        if (!q) return;
        const id = /^(c|se|s|b|cr)\s*[-#:]?\s*\d+$/i.test(q) || !isAdmin;
        router.push(`${id ? '/admin/find' : '/admin/users'}?q=${encodeURIComponent(q)}`);
      }}
    >
      <label className="flex items-center gap-2.5 rounded-full bg-paper px-4 py-2.5 text-muted ring-brand focus-within:ring-2">
        <Search size={16} className="shrink-0" />
        <input name="q" type="search" autoFocus={focus} autoComplete="off" placeholder={isAdmin ? 'Find a student, or an ID like B-43' : 'Find by ID, like B-43'} aria-label="Search" className="w-full min-w-0 bg-transparent text-sm text-ink outline-none placeholder:text-muted" />
      </label>
    </form>
  );
}
