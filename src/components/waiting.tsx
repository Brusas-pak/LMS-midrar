'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { markRemindersRead } from '@/app/actions/reminders';

/**
 * The number on the bell and on the phone app's menu. A page that knows it tells this store, so no page asks
 * the database for it again. For staff it is how much work waits (`n`); for students, the reminders they have
 * not seen yet (`marks`), so it goes away once the Reminders page has shown them.
 */
let work = 0;
let marks: string[] = [];
let shown = 0;
/** Seen in this tab: a page kept from before (Back) must not bring the number back. */
const seen = new Set<string>();
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
function update() {
  const next = work + marks.filter((m) => !seen.has(m)).length;
  if (next === shown) return;
  shown = next;
  subs.forEach((f) => f());
}

export const useWaiting = () => useSyncExternalStore(subscribe, () => shown, () => 0);

export const wasSeen = (mark?: string) => mark !== undefined && seen.has(mark);

const NONE: string[] = [];
export function WaitingCount({ n = 0, unread = NONE }: { n?: number; unread?: string[] }) {
  const list = unread.join(' ');
  useEffect(() => {
    work = n;
    marks = list ? list.split(' ') : [];
    update();
  }, [n, list]);
  return null;
}

/** On the Reminders page: what is on the screen now counts as read, on every device of this student. */
export function MarkRead({ unread }: { unread: string[] }) {
  const list = unread.join(' ');
  useEffect(() => {
    if (!list) return;
    // A moment on the page, not just passing through.
    const t = setTimeout(() => {
      const now = list.split(' ');
      now.forEach((m) => seen.add(m));
      update();
      markRemindersRead(now).catch(() => {});
    }, 900);
    return () => clearTimeout(t);
  }, [list]);
  return null;
}

/** The number on a bell. */
export function BellCount() {
  const n = useWaiting();
  if (!n) return null;
  return (
    <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#c02626] px-1 text-[10.5px] font-bold tabular-nums text-white">
      {n > 9 ? '9+' : n}<span className="sr-only"> new</span>
    </span>
  );
}
