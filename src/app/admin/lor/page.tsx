import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Form from 'next/form';
import Link from 'next/link';
import { ChevronRight, FileDown, FileSignature, PenLine, Search, UsersRound } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { formatClassTime } from '@/lib/live';
import { listLors, lorCounts, lorStaff, type LorRow } from '@/lib/lor';
import { CopyId } from '@/components/CopyId';
import { BADGE } from './badge';
import { TABS, filterQuery, readFilter } from './filter';

export const metadata = { title: 'Letters of Recommendation' };

const LIMIT = 300;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' });
const letterWord = (r: LorRow) => (r.status !== 'approved' ? '' : r.letter === 'none' ? 'Letter to make' : r.letter === 'ready' ? 'Letter ready' : 'Letter downloaded');

type Params = Promise<Record<string, string | string[] | undefined>>;

async function Content({ searchParams }: { searchParams: Params }) {
  await requireUser('admin');
  const sp = await searchParams;
  const f = readFilter((k) => [sp[k]].flat()[0]);
  const [rows, counts, staff] = await Promise.all([listLors(f, LIMIT), lorCounts(), lorStaff()]);
  const narrowed = !!f.q || f.by !== null || !!f.month;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="site-only flex items-center gap-2 text-xl font-bold tracking-tight"><FileSignature size={20} className="text-brand" /> Letters of Recommendation</h1>
          <p className="text-sm text-muted">{counts.open} open · {counts.disputes} disputes waiting · {counts.letters} {counts.letters === 1 ? 'letter' : 'letters'} to make</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/lor/letters" className="btn-ghost min-h-11"><PenLine size={16} /> Letter designs</Link>
          <Link href="/admin/lor/coordinators" className="btn-ghost min-h-11"><UsersRound size={16} /> Coordinators</Link>
          <a href={`/admin/lor/export${filterQuery(f)}`} className="site-only btn-ghost min-h-11"><FileDown size={16} /> Excel</a>
        </div>
      </div>

      <Form key={filterQuery(f)} action="/admin/lor" className="mb-3 flex flex-wrap items-end gap-2" role="search">
        {f.show !== 'all' && <input type="hidden" name="show" value={f.show} />}
        <label className="min-w-56 flex-1 text-xs text-muted">
          Search
          <input type="search" name="q" defaultValue={f.q} maxLength={100} className="input mt-1" placeholder="Name, email, phone, LoR number or course" />
        </label>
        <label className="text-xs text-muted">
          Coordinator
          <select name="by" defaultValue={f.by ?? ''} className="input mt-1">
            <option value="">Everyone</option><option value="0">Not taken yet</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted">
          Month sent
          <input type="month" name="month" defaultValue={f.month} className="input mt-1" />
        </label>
        <button type="submit" className="btn-primary min-h-11"><Search size={16} /> Search</button>
        {narrowed && <Link href={`/admin/lor${filterQuery(f, { q: '', by: null, month: '' })}`} className="btn-ghost min-h-11">Clear</Link>}
      </Form>

      <nav className="ap-chips mb-4" aria-label="Filter">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/admin/lor${filterQuery(f, { show: k })}`} replace aria-current={k === f.show ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="card p-6 text-sm text-muted">{narrowed ? 'No request matches this search.' : 'Nothing here.'}</p>
      ) : (
        <>
          <div className="app-only">
            <div className="card divide-y divide-line overflow-hidden">
              {rows.map((r) => (
                <Link key={r.id} href={`/admin/lor/${r.id}`} prefetch={false} className="ap-row">
                  <span className="ap-text">
                    <b dir="auto">{r.name}</b>
                    <small>{r.course} · {r.batch}</small>
                    <small>{r.ref}</small>
                    <small>{r.disputeOpen ? 'Asked to check again' : r.status === 'viva' && r.vivaAt ? `Viva ${formatClassTime(r.vivaAt)}` : letterWord(r) || `Sent ${day(r.createdAt)}`}</small>
                  </span>
                  <span className={`ap-pill ${BADGE[r.status][1]}`}>{BADGE[r.status][0]}</span>
                  <ChevronRight size={18} />
                </Link>
              ))}
            </div>
          </div>
          <div className="site-only">
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="p-2.5">Student</th><th className="p-2.5">Course</th><th className="p-2.5">Status</th><th className="p-2.5">Viva</th><th className="p-2.5">Coordinator</th><th className="p-2.5">Sent</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const [label, tone] = BADGE[r.status];
                    return (
                      <tr key={r.id} className="border-b border-line last:border-0 hover:bg-brand/5">
                        <td className="p-2.5">
                          <Link href={`/admin/lor/${r.id}`} prefetch={false} className="font-semibold hover:text-brand-dark" dir="auto">{r.name}</Link>
                          <p className="text-xs text-muted">{r.email}</p>
                          <CopyId id={r.ref} className="mt-1" />
                        </td>
                        <td className="p-2.5">{r.course}<p className="text-xs text-muted">{r.batch} · {r.copy === 'hard' ? 'printed' : 'soft'}</p></td>
                        <td className="p-2.5">
                          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
                          {r.disputeOpen && <span className="ml-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">Dispute</span>}
                          {letterWord(r) && <p className="mt-1 text-xs text-muted">{letterWord(r)}</p>}
                        </td>
                        <td className="p-2.5 text-xs">{r.status === 'viva' && r.vivaAt ? formatClassTime(r.vivaAt) : '—'}</td>
                        <td className="p-2.5 text-xs">{r.handler ?? '—'}</td>
                        <td className="p-2.5 text-xs text-muted">{day(r.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {rows.length === LIMIT && <p className="mt-2 text-xs text-muted">Showing the first {LIMIT}. Search to find older ones; Excel holds them all.</p>}
        </>
      )}
    </>
  );
}

export default function AdminLorPage(props: { searchParams: Params }) {
  return (
    <Suspense fallback={<Skeleton shape="searchTable" />}>
      <Content {...props} />
    </Suspense>
  );
}
