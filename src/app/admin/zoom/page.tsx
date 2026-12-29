import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { LockKeyhole, ShieldAlert } from 'lucide-react';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { zoomConfigured } from '@/lib/zoom';
import { secretsReady } from '@/lib/secretBox';
import { doorCodeSet, vaultHasPassword, vaultMinutesLeft, vaultSecondsLeft } from '@/lib/zoomVault';
import { ZoomAccounts } from '../settings/ZoomSettings';
import { DoorCodeForm, LockButton, VaultGate } from './VaultGate';

export const metadata: Metadata = { title: 'Zoom accounts', robots: { index: false, follow: false } };

async function Body() {
  const user = await requireUser('admin');
  if (!user.superAdmin)
    return (
      <div className="card flex items-start gap-3 p-6">
        <ShieldAlert className="mt-0.5 shrink-0 text-red-600" size={22} />
        <div>
          <p className="font-bold tracking-tight">Only the super admin can open this page.</p>
          <p className="mt-1 text-sm text-muted">Zoom accounts are added and turned off by the super admin only.</p>
        </div>
      </div>
    );
  if (!secretsReady())
    return <p className="card p-6 text-sm">DATA_KEY is not set on the server, so this page cannot be opened safely.</p>;

  const left = await vaultMinutesLeft(user);
  const secs = await vaultSecondsLeft(user);
  if (!left) return <VaultGate first={!(await vaultHasPassword())} />;

  const accounts = await query<{ id: string; label: string; client_id: string; active: boolean }>(
    'SELECT id, label, client_id, active FROM zoom_accounts ORDER BY id'
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100">
        <span className="flex items-center gap-2"><LockKeyhole size={16} /> Open for {left} more minute{left === 1 ? '' : 's'}, then it locks by itself.</span>
        <LockButton seconds={secs} />
      </div>
      <section className="card p-5">
        <p className="mb-4 text-sm text-muted">
          Keys are checked with Zoom, stored encrypted and never shown again. Other admins only see the names, to pick one for a class.
        </p>
        <ZoomAccounts
          main={zoomConfigured()}
          canAdd
          rows={accounts.map((a) => ({ id: Number(a.id), label: a.label, hint: `…${a.client_id.slice(-4)}`, active: a.active }))}
        />
      </section>
      <VaultGate change />
      <DoorCodeForm set={await doorCodeSet()} />
    </div>
  );
}

export default function ZoomPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="site-only text-xl font-bold tracking-tight">Zoom accounts</h1>
      <p className="mb-5 mt-1 text-sm text-muted">Super admin only, behind its own password.</p>
      <Suspense fallback={<Skeleton shape="form" />}>
        <Body />
      </Suspense>
    </div>
  );
}
