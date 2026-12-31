import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Download, ShieldCheck } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { vaultMinutesLeft, vaultSecondsLeft } from '@/lib/zoomVault';
import { deviceLine, placeLine } from '@/lib/deviceInfo';
import { chainCheck, KINDS, liveSessions, logRows, readFilter, summary } from '@/lib/securityRoom';
import { LockButton, VaultGate } from '../zoom/VaultGate';
import { SignOutButton } from '../users/[id]/DeviceButtons';

export const metadata: Metadata = { title: 'Not found', robots: { index: false, follow: false } };

const when = (d: Date | string | null) =>
  d ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' }).format(new Date(d)) : '—';
const BAD = new Set(['login_failed', 'login_blocked', 'vault_wrong', 'ip_change', 'login_new_device', 'two_step_wrong', 'two_step_reset', 'backup_code_used']);

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  // Anyone but the super admin sees an ordinary "not found": the room does not exist for them.
  if (!user?.superAdmin) notFound();
  const left = await vaultMinutesLeft(user, 'room');
  const secs = await vaultSecondsLeft(user, 'room');
  if (!left)
    return (
      <div className="mx-auto max-w-md pt-10">
        <VaultGate room />
      </div>
    );

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  const f = readFilter(await searchParams, today);
  const [rows, sum, chain, sessions] = await Promise.all([logRows(f, 300), summary(f), chainCheck(), liveSessions(300, f.q)]);
  const qs = new URLSearchParams({ period: f.period, ...(f.from && { from: f.from }), ...(f.to && { to: f.to }), ...(f.kind && { kind: f.kind }), ...(f.q && { q: f.q }) });
  const tiles: [string, number, boolean][] = [
    ['Sign-ins', (sum.by.login ?? 0) + (sum.by.login_new_device ?? 0), false],
    ['New devices', sum.by.login_new_device ?? 0, true],
    ['Wrong passwords', sum.by.login_failed ?? 0, true],
    ['Blocked', sum.by.login_blocked ?? 0, true],
    ['Network changed', sum.by.ip_change ?? 0, true],
    ['Signed out by admin', sum.by.signed_out_by_admin ?? 0, false],
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <ShieldCheck className="text-brand" />
        <h1 className="text-2xl font-bold tracking-tight">Security room</h1>
        <span className="text-sm text-muted">Open for {left} min ·</span>
        <LockButton room seconds={secs} />
        <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${chain.brokenAt ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {chain.brokenAt ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
          {chain.brokenAt ? `Log was changed at row ${chain.brokenAt}` : `Log untouched · ${chain.rows} rows checked`}
        </span>
      </div>

      <form className="card flex flex-wrap items-end gap-3 p-4" method="get">
        <label className="text-sm">
          <span className="block text-xs text-muted">Period</span>
          <select name="period" defaultValue={f.period} className="input py-1.5">
            <option value="week">This week</option>
            <option value="month">This month</option>
            <option value="all">Everything</option>
            <option value="custom">Dates below</option>
          </select>
        </label>
        <label className="text-sm"><span className="block text-xs text-muted">From</span><input type="date" name="from" defaultValue={f.from} className="input py-1.5" /></label>
        <label className="text-sm"><span className="block text-xs text-muted">To</span><input type="date" name="to" defaultValue={f.to} className="input py-1.5" /></label>
        <label className="text-sm">
          <span className="block text-xs text-muted">What</span>
          <select name="kind" defaultValue={f.kind} className="input py-1.5">
            <option value="">Everything</option>
            {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="min-w-48 flex-1 text-sm"><span className="block text-xs text-muted">Name, email, IP or device</span><input name="q" defaultValue={f.q} maxLength={80} className="input py-1.5" autoComplete="off" /></label>
        <button className="btn-primary">Show</button>
        <a className="btn-ghost" href={`/admin/basement/export?${qs}`}><Download size={15} /> Excel</a>
        <a className="btn-ghost" href="/admin/basement/export?period=week"><Download size={15} /> This week</a>
        <a className="btn-ghost" href="/admin/basement/export?period=month"><Download size={15} /> This month</a>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {tiles.map(([label, n, warn]) => (
          <div key={label} className="card p-4">
            <p className="text-xs text-muted">{label}</p>
            <p className={`text-2xl font-bold tracking-tight ${warn && n > 0 ? 'text-red-600' : ''}`}>{n}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Watch title="IPs with wrong passwords" empty="None" rows={sum.ips.map((r) => [r.ip, `${r.n} tries · ${r.emails} emails · last ${when(r.last)}`])} />
        <Watch title="Emails being tried" empty="None" rows={sum.emails.map((r) => [r.email || '(empty)', `${r.n} tries · ${r.ips} IPs · last ${when(r.last)}`])} />
        <Watch title="Accounts signed in from several countries" empty="None" rows={sum.countries.map((r) => [r.name, r.places])} />
      </div>

      <section className="card overflow-x-auto">
        <p className="p-4 pb-2 font-bold tracking-tight">Signed in right now ({sessions.length})</p>
        <table className="w-full min-w-[900px] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr><th className="px-4 py-2">Person</th><th>Device</th><th>Place · IP</th><th>Signed in</th><th>Active</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sessions.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-2"><Link className="font-semibold hover:underline" href={`/admin/users/${s.user_id}`}>{s.name}</Link> <span className="text-xs text-muted">{s.role}</span></td>
                <td>{deviceLine(s.info)}</td>
                <td className="text-muted">{[placeLine(s.info), s.last_ip].filter(Boolean).join(' · ') || '—'}</td>
                <td className="text-muted">{when(s.created_at)}</td>
                <td className="text-muted">{when(s.last_seen)}</td>
                <td className="pr-4"><SignOutButton userId={Number(s.user_id)} sessionId={Number(s.id)} label="Sign out" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card overflow-x-auto">
        <p className="p-4 pb-2 font-bold tracking-tight">Log {rows.length === 300 && <span className="text-xs font-normal text-muted">(latest 300 shown; Excel has all)</span>}</p>
        <table className="w-full min-w-[1100px] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr><th className="px-4 py-2">When</th><th>What</th><th>Who</th><th>IP</th><th>Place</th><th>Device</th><th>Browser says</th><th>Device id</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className={BAD.has(r.kind) ? 'bg-red-50/60' : ''}>
                <td className="whitespace-nowrap px-4 py-2 text-muted">{when(r.at)}</td>
                <td className="whitespace-nowrap font-semibold">{KINDS[r.kind] ?? r.kind}{r.by_name ? ` (by ${r.by_name})` : ''}</td>
                <td>{r.name ?? <span className="text-muted">no account</span>} <span className="block text-xs text-muted">{r.email}</span></td>
                <td className="font-mono text-xs">{r.ip || '—'}{typeof r.info.from === 'string' ? <span className="block text-muted">was {r.info.from}</span> : null}</td>
                <td className="text-muted">{placeLine(r.info) || '—'}</td>
                <td>{r.info.browser ? deviceLine(r.info) : '—'}</td>
                <td className="text-xs text-muted">{[r.info.screen, r.info.tz, r.info.lang].filter(Boolean).join(' · ') || '—'}</td>
                <td className="font-mono text-xs text-muted">{r.device_id ? r.device_id.slice(0, 8) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Watch({ title, rows, empty }: { title: string; rows: [string, string][]; empty: string }) {
  return (
    <div className="card p-4">
      <p className="mb-2 font-bold tracking-tight">{title}</p>
      {rows.length === 0 ? <p className="text-sm text-muted">{empty}</p> : (
        <ul className="space-y-1.5 text-sm">
          {rows.map(([a, b], i) => <li key={i}><span className="font-mono text-xs">{a}</span><span className="block text-xs text-muted">{b}</span></li>)}
        </ul>
      )}
    </div>
  );
}

export default function BasementPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={null}>
      <Body searchParams={props.searchParams} />
    </Suspense>
  );
}
