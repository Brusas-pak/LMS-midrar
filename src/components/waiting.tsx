'use client';

import { useEffect, useSyncExternalStore } from 'react';

/** How many reminders wait for this student: a page that knows it tells the phone app's bottom menu, so no page asks the database for it again. */
let count = 0;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export const useWaiting = () => useSyncExternalStore(subscribe, () => count, () => 0);

export function WaitingCount({ n }: { n: number }) {
  useEffect(() => {
    if (n === count) return;
    count = n;
    subs.forEach((f) => f());
  }, [n]);
  return null;
}
