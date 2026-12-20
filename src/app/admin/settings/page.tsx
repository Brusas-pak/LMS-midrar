import { Suspense } from 'react';
import { query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { zoomConfigured } from '@/lib/zoom';
import { secretsReady } from '@/lib/secretBox';
import { ZoomAccounts, RecordingSwitch } from './ZoomSettings';
import { WhatsappSettings } from './WhatsappSettings';
import { whatsappReady } from '@/lib/whatsapp';

export const metadata = { title: 'System settings' };

async function Body() {
  await requireUser('admin');
  const accounts = await query<{ id: string; label: string; client_id: string; active: boolean }>(
    'SELECT id, label, client_id, active FROM zoom_accounts ORDER BY id'
  );
  const rec = await queryOne<{ value: { autoAdd?: boolean } }>("SELECT value FROM app_settings WHERE key = 'recordings'");
  const wa = await queryOne<{ owner: string | null; name: string | null }>(
    `SELECT s.value->>'owner' AS owner, u.name FROM app_settings s LEFT JOIN users u ON u.id = (s.value->>'adminId')::bigint WHERE s.key = 'whatsapp'`
  );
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
          Each new live class has its own switch &ldquo;Upload the recording here by itself&rdquo; (Zoom cloud recording needs a paid Zoom plan). This sets where that
          switch starts. It belongs to this site only: the demo and the real site each keep their own.
        </p>
        <RecordingSwitch on={!!rec?.value?.autoAdd} />
      </section>
      <section className="card h-fit p-5">
        <h2 className="font-bold tracking-tight">WhatsApp assistant</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          Your own WhatsApp agent (WhatsApp &gt; Settings &gt; Agents): paste the schedule there, reply &ldquo;yes&rdquo;, and the classes are made here. It also
          sends today&apos;s classes each morning and a reminder 45 minutes before each class. Its chat is not end-to-end encrypted, so it never sends student data.
        </p>
        <WhatsappSettings ready={whatsappReady()} linked={!!wa?.owner} by={wa?.name ?? 'an admin'} />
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
