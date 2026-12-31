'use client';

import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';

const flat = (s: string) => s.toLowerCase().replace(/[\s-]+/g, '');

/**
 * "Check your status": the student writes an LoR ID (or a course) and sees that request with its status.
 * It searches only the student's own requests, which are already on the page: nobody else's ID gives an answer.
 * `first`: the ID from an email or a notification, looked up at once.
 */
export function LorList({ items, first }: { items: { id: number; ref: string; status: string; words: string; node: ReactNode }[]; first: string }) {
  const [q, setQ] = useState(first);
  const [asked, setAsked] = useState(first);
  const want = flat(asked);
  const shown = want ? items.filter((x) => flat(x.words).includes(want)) : items;
  const all = () => {
    setQ('');
    setAsked('');
  };
  if (!items.length && !first) return null;
  return (
    <>
      <form
        className="card p-5"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setAsked(q.trim());
        }}
      >
        <label htmlFor="lor-id" className="text-base font-bold tracking-tight">Check your status</label>
        <div className="mt-2 flex flex-wrap gap-2">
          <span className="relative min-w-0 flex-[1_1_13rem]">
            <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input id="lor-id" type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="input !pl-10" placeholder="LoR ID, e.g. LOR-2026-1A2B3C4D" />
          </span>
          <button type="submit" className="btn-primary min-h-11 max-sm:w-full" disabled={!q.trim()}>Check status</button>
        </div>
        <div role="status" className="text-sm">
          {want && shown.length === 1 && <p className="mt-3">{shown[0].ref}: <strong>{shown[0].status}</strong></p>}
          {want && shown.length > 1 && <p className="mt-3">{shown.length} requests found.</p>}
          {want && !shown.length && <p className="mt-3 text-red-700">This account has no request with that ID. Check the ID, or sign in with the account that sent the request.</p>}
        </div>
        {want && shown.length < items.length && <button type="button" className="btn-ghost mt-3 text-sm" onClick={all}>Show all my requests</button>}
      </form>
      {items.map((x) => <div key={x.id} hidden={!shown.includes(x)}>{x.node}</div>)}
    </>
  );
}
