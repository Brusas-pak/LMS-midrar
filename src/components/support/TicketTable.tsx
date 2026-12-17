import Link from 'next/link';
import { MessageSquare } from 'lucide-react';
import { SERVICE_LABEL, when, type TicketRow } from '@/lib/tickets';

const chip = (on: boolean) =>
  `rounded-full border px-4 py-1.5 text-xs font-bold uppercase tracking-wide transition ${on ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-surface text-muted hover:text-ink'}`;

/** Filters (service, status) as links, then the ticket table. */
export function TicketTable({ base, rows, service, status, staff }: { base: string; rows: TicketRow[]; service: string; status: string; staff?: boolean }) {
  const href = (s: string, st: string) => {
    const q = new URLSearchParams();
    if (s) q.set('service', s);
    if (st) q.set('status', st);
    const qs = q.toString();
    return qs ? `${base}?${qs}` : base;
  };
  return (
    <>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Link href={href('', status)} className={chip(!service)}>All</Link>
          {Object.entries(SERVICE_LABEL).map(([k, v]) => (
            <Link key={k} href={href(k, status)} className={chip(service === k)}>{v}</Link>
          ))}
        </div>
        <div className="flex gap-2">
          {[['', 'All'], ['open', 'Open'], ['closed', 'Closed']].map(([k, v]) => (
            <Link key={k} href={href(service, k)} className={chip(status === k)}>{v}</Link>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card mt-5 grid place-items-center p-12 text-center">
          <MessageSquare className="text-muted" />
          <p className="mt-2 font-semibold">No tickets here</p>
        </div>
      ) : (
        <div className="card mt-5 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">Ticket</th>
                {staff && <th className="px-4 py-3">Student</th>}
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Last reply</th>
                <th className="px-4 py-3">Opened</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((t) => (
                <tr key={t.id} className="group relative transition hover:bg-paper">
                  <td className="px-4 py-3 font-semibold">
                    <Link href={`${base}/${t.id}`} className="after:absolute after:inset-0">#{t.id}</Link>
                  </td>
                  {staff && <td className="px-4 py-3">{t.student}</td>}
                  <td className="px-4 py-3 text-muted">{SERVICE_LABEL[t.service]}</td>
                  <td className="px-4 py-3 font-medium group-hover:text-brand-dark">{t.subject}</td>
                  <td className="px-4 py-3"><p>{t.lastBy}</p><p className="text-xs text-muted">{when(t.lastAt)}</p></td>
                  <td className="px-4 py-3 text-muted">{when(t.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${t.status === 'open' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      {t.status === 'open' ? 'Open' : 'Closed'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
