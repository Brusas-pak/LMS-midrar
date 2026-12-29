import { Suspense } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { Skeleton } from '@/components/Skeleton';
import { WaitingCount } from '@/components/waiting';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { pendingAccessRequests } from '@/lib/accessRequests';
import { pendingRequests } from '@/lib/pwRequests';
import { waitingForStaff, type WaitKind } from '@/lib/staffHome';
import { ApprovalButtons, MoreTimeButtons, PasswordRequestButtons } from '../users/ApprovalButtons';
import { WAIT, WAIT_ORDER } from '../waitingLook';

export const metadata = { title: 'Waiting for you' };

const when = (d: Date | string) =>
  new Date(d).toLocaleString('en-US', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

type Card = { key: string; kind: WaitKind; name: string; line: string; note?: string; href: string; act?: React.ReactNode };

/** Everything students ask of the office, in one place, each with its answer. Admins only. */
async function Content({ searchParams }: PageProps<'/admin/waiting'>) {
  await requireUser('admin');
  const asked = String((await searchParams).kind ?? '');
  const [rows, signups, times, passwords] = await Promise.all([
    waitingForStaff(),
    query<{ id: string; name: string; email: string; phone: string; created_at: Date | string }>(
      `SELECT id, name, email, phone, created_at FROM users WHERE approval = 'pending' AND active ORDER BY created_at LIMIT 50`
    ),
    pendingAccessRequests(),
    pendingRequests(),
  ]);
  const cards: Card[] = [
    ...signups.map((u) => ({ key: `s${u.id}`, kind: 'signup' as const, name: u.name, line: `${u.email} · ${u.phone || 'no phone'} · ${when(u.created_at)}`, href: `/admin/users/${u.id}`, act: <ApprovalButtons id={Number(u.id)} /> })),
    ...times.map((t) => ({ key: `t${t.id}`, kind: 'time' as const, name: t.name, line: `${t.course} · ${t.batch} · ended ${t.expired}`, note: t.note, href: `/admin/users/${t.userId}`, act: <MoreTimeButtons id={t.id} /> })),
    ...passwords.map((p) => ({ key: `p${p.id}`, kind: 'password' as const, name: p.name, line: `${p.email} · ${p.source === 'forgot' ? 'from Forgot password' : 'from their profile'} · ${when(p.created_at)}`, href: `/admin/users/${p.user_id}`, act: <PasswordRequestButtons id={p.id} /> })),
    ...rows
      .filter((r) => r.kind === 'ticket' || r.kind === 'lor' || r.kind === 'print')
      .map((r) => ({ key: `${r.kind}${r.id}`, kind: r.kind, name: r.name, line: `${r.what} · ${when(r.at)}`, href: WAIT[r.kind].href(r.id), act: <span className="ap-pill bg-amber-50 text-amber-800">{r.step}</span> })),
  ];
  const kinds = WAIT_ORDER.filter((k) => cards.some((c) => c.kind === k));
  const kind = kinds.find((k) => k === asked);
  const shown = WAIT_ORDER.flatMap((k) => cards.filter((c) => c.kind === k && (!kind || c.kind === kind)));

  return (
    <>
      <WaitingCount n={cards.length} />
      {kinds.length > 1 && (
        <nav className="ap-chips !mb-3.5" aria-label="Kind of request">
          <Link href="/admin/waiting" replace aria-current={kind ? undefined : 'page'}>All {cards.length}</Link>
          {kinds.map((k) => (
            <Link key={k} href={`/admin/waiting?kind=${k}`} replace aria-current={k === kind ? 'page' : undefined}>{WAIT[k].tab} {cards.filter((c) => c.kind === k).length}</Link>
          ))}
        </nav>
      )}
      {shown.length === 0 && (
        <div className="card grid place-items-center gap-2 px-6 py-12 text-center">
          <span className="ap-ic bg-emerald-50 text-emerald-700"><Check size={20} /></span>
          <p className="font-semibold">Nothing is waiting</p>
          <p className="text-sm text-muted">New sign-ups, tickets, letters and certificates show here.</p>
        </div>
      )}
      <ul className="stack space-y-3">
        {shown.map((c) => {
          const K = WAIT[c.kind];
          return (
            <li key={c.key} className="card p-4">
              <div className="flex items-start gap-3">
                <span className={`ap-ic ${K.tone}`}><K.icon size={20} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-muted">{K.what}</p>
                  <Link href={c.href} className="block text-[15px] font-semibold hover:underline" dir="auto">{c.name}</Link>
                  <p className="break-words text-[13px] text-muted">{c.line}</p>
                  {c.note && <p className="mt-1 text-[13px] italic text-muted" dir="auto">“{c.note}”</p>}
                </div>
              </div>
              <div className="wait-act mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
                {c.act}
                {(c.kind === 'ticket' || c.kind === 'lor' || c.kind === 'print') && <Link href={c.href} className="btn-primary min-h-11">{c.kind === 'ticket' ? 'Answer' : 'Open'}</Link>}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default function WaitingPage(props: PageProps<'/admin/waiting'>) {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="site-only mb-4 text-xl font-bold tracking-tight">Waiting for you</h1>
      <Suspense fallback={<Skeleton shape="stack" />}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}
