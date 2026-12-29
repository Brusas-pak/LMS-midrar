'use client';

import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';

/** The student's requests; with more than one, a box to find one by its LoR number, course or status. Searches only what is on the page. */
export function LorList({ items }: { items: { id: number; words: string; node: ReactNode }[] }) {
  const [q, setQ] = useState('');
  const flat = (s: string) => s.toLowerCase().replace(/[\s-]+/g, '');
  const want = flat(q);
  const shown = items.filter((x) => flat(x.words).includes(want));
  return (
    <>
      {items.length > 1 && (
        <label className="relative block">
          <span className="sr-only">Search your requests</span>
          <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} autoComplete="off" className="input !pl-10" placeholder="Search by LoR number or course" />
        </label>
      )}
      {items.map((x) => <div key={x.id} hidden={!shown.includes(x)}>{x.node}</div>)}
      {items.length > 0 && !shown.length && <p className="card p-5 text-sm text-muted" role="status">No request matches this search.</p>}
    </>
  );
}
