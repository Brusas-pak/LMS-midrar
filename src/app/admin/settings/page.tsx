import { Suspense } from 'react';
import { query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { zoomConfigured } from '@/lib/zoom';
import { secretsReady } from '@/lib/secretBox';
import { ZoomAccounts, RecordingSwitch } from './ZoomSettings';

export const metadata = { title: 'System settings' };

async function Body() {
  await requireUser('admin');
  const accounts = await query<{ id: string; label: string; client_id: string; active: boolean }>(
    'SELECT id, label, client_id, active FROM zoom_accounts ORDER BY id'
  );
  const rec = await queryOne<{ value: { autoAdd?: boolean } }>("SELECT value FROM app_settings WHERE key = 'recordings'");
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="card p-5">
        <h2 className="font-bold tracking-tight">Zoom accounts</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          When you schedule a live class you choose which account makes the meeting. Keys are checked with Zoom, stored encrypted and never shown again.
        </p>
        <ZoomAccounts
          main={zoomConfigured()}
          canAdd={secretsReady()}
          // Only the last 4 characters of the Client ID, so the office can tell accounts apart.
          rows={accounts.map((a) => ({ id: Number(a.id), label: a.label, hint: `…${a.client_id.slice(-4)}`, active: a.active }))}
        />
      </section>
      <section className="card h-fit p-5">
        <h2 className="font-bold tracking-tight">Cloud recordings</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          Classes scheduled with &ldquo;Record in Zoom cloud&rdquo; are recorded by Zoom (needs a paid Zoom plan). With this on, each recording is added to its section as
          soon as Zoom has it ready. This setting belongs to this site only: the demo and the real site each keep their own.
        </p>
        <RecordingSwitch on={!!rec?.value?.autoAdd} />
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-5 text-xl font-bold tracking-tight">System settings</h1>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <Body />
      </Suspense>
    </div>
  );
}
