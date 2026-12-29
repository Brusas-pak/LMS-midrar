import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { zoomConfigured } from '@/lib/zoom';
import Link from 'next/link';
import { ExternalLink, Video } from 'lucide-react';
import { RecordingSwitch } from './ZoomSettings';
import { WhatsappSettings } from './WhatsappSettings';
import { LoginLimit } from './LimitSettings';
import { loginDeviceLimit } from '@/lib/limits';
import { whatsappReady } from '@/lib/whatsapp';

export const metadata = { title: 'System settings' };

async function Body() {
  const user = await requireUser('admin');
  // Names only: the keys and Client IDs are on the super admin's own page.
  const accounts = await query<{ id: string; label: string; active: boolean }>('SELECT id, label, active FROM zoom_accounts ORDER BY id');
  const rec = await queryOne<{ value: { autoAdd?: boolean } }>("SELECT value FROM app_settings WHERE key = 'recordings'");
  const wa = await queryOne<{ owner: string | null; name: string | null }>(
    `SELECT s.value->>'owner' AS owner, u.name FROM app_settings s LEFT JOIN users u ON u.id = (s.value->>'adminId')::bigint WHERE s.key = 'whatsapp'`
  );
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="card p-5">
        <h2 className="font-bold tracking-tight">Zoom accounts</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          When you schedule a live class you choose which account makes the meeting. Only the super admin adds or turns off accounts, on a page with its own password.
        </p>
        <ul className="divide-y divide-line rounded-xl border border-line text-sm">
          <li className="flex items-center gap-3 px-3 py-2.5">
            <Video size={16} className="text-brand-dark" />
            <span className="flex-1 font-medium">Main account</span>
            <span className={`text-xs font-semibold ${zoomConfigured() ? 'text-emerald-700' : 'text-red-600'}`}>{zoomConfigured() ? 'Connected' : 'Not set'}</span>
          </li>
          {accounts.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2.5">
              <Video size={16} className={a.active ? 'text-brand-dark' : 'text-muted'} />
              <span className="flex-1 font-medium">{a.label}</span>
              <span className="text-xs text-muted">{a.active ? 'In use' : 'Off'}</span>
            </li>
          ))}
        </ul>
        {user.superAdmin && (
          <Link href="/admin/zoom" target="_blank" rel="noopener noreferrer" className="btn-ghost mt-3 text-sm">
            <ExternalLink size={15} /> Manage Zoom accounts (new tab)
          </Link>
        )}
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
        <h2 className="font-bold tracking-tight">Student devices</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          How many devices one student may be signed in on at the same time. A live class opens on one device only.
        </p>
        <LoginLimit value={await loginDeviceLimit()} canEdit={user.superAdmin} />
      </section>
      <section className="card h-fit p-5">
        <h2 className="font-bold tracking-tight">WhatsApp assistant</h2>
        <p className="mb-4 mt-1 text-sm text-muted">Paste the day&apos;s schedule in WhatsApp: it makes the classes here and sends class reminders.</p>
        <WhatsappSettings ready={whatsappReady()} linked={!!wa?.owner} by={wa?.name ?? 'an admin'} />
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="site-only mb-5 text-xl font-bold tracking-tight">System settings</h1>
      <Suspense fallback={<Skeleton shape="settings" />}>
        <Body />
      </Suspense>
    </div>
  );
}
