import type { LorFilter } from '@/lib/lor';

export const TABS = [
  ['all', 'All'], ['open', 'To do'], ['viva', 'Viva set'], ['disputes', 'Disputes'], ['letters', 'Letter to make'], ['approved', 'Approved'], ['rejected', 'Not approved'], ['withdrawn', 'Withdrawn'],
] as const;

/** The list and its Excel file read the same address, so the file always holds what the page shows. */
export function readFilter(get: (k: string) => string | null | undefined): Required<LorFilter> {
  const show = String(get('show') ?? '');
  const by = String(get('by') ?? '');
  const month = String(get('month') ?? '');
  return {
    show: TABS.some(([k]) => k === show) ? show : 'all',
    q: String(get('q') ?? '').trim().slice(0, 100),
    by: /^\d{1,9}$/.test(by) ? Number(by) : null,
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : '',
  };
}

export function filterQuery(f: Required<LorFilter>, patch: Partial<LorFilter> = {}) {
  const n = { ...f, ...patch };
  const p = new URLSearchParams();
  if (n.show !== 'all') p.set('show', n.show);
  if (n.q) p.set('q', n.q);
  if (n.by !== null) p.set('by', String(n.by));
  if (n.month) p.set('month', n.month);
  const s = p.toString();
  return s ? `?${s}` : '';
}
