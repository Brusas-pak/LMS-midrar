import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { AppMenu } from '@/components/AppMenu';
import QRCode from 'qrcode';
import { Mail, MapPin, Phone } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { queryOne } from '@/lib/db';
import { cardCodeFor } from '@/lib/card';
import { StudentShell } from '@/components/StudentShell';
import { ProfileForms } from './ProfileForms';
import { openRequestOf } from '@/lib/pwRequests';
import { PhotoPicker } from '@/components/PhotoPicker';
import { PushCard } from '@/components/PushCard';

export const metadata = { title: 'Profile' };

async function Profile() {
  const user = await requireUser('student');
  const u = await queryOne<{ name: string; email: string; phone: string; city: string; country: string; created_at: Date | string }>(
    'SELECT name, email, phone, city, country, created_at FROM users WHERE id = $1',
    [user.id]
  );
  if (!u) return null;
  const code = await cardCodeFor(user.id);
  // Drawn on the server as SVG: the code never needs a third-party QR service.
  const qr = await QRCode.toString(code, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1d1b19', light: '#ffffff' } });
  const place = [u.city, u.country].filter(Boolean).join(', ');
  const since = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(u.created_at));

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      {/* Student card */}
      <section className="rise h-fit overflow-hidden rounded-3xl border border-line bg-surface shadow-sm">
        <div className="relative h-28 bg-gradient-to-br from-brand to-[#c2410c]">
          <span className="absolute left-5 top-4 text-[11px] font-bold uppercase tracking-[0.2em] text-white/80">Student card</span>
        </div>
        <div className="-mt-12 px-6 pb-6 text-center">
          <PhotoPicker id={user.id} name={u.name} photo={user.photo} />
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight">{u.name}</h1>
          <p className="text-sm text-muted">Student since {since}</p>
          <div className="mt-4 space-y-1.5 text-sm">
            <p className="flex items-center justify-center gap-2"><Mail size={14} className="text-brand" /> {u.email}</p>
            {u.phone && <p className="flex items-center justify-center gap-2"><Phone size={14} className="text-brand" /> {u.phone}</p>}
            {place && <p className="flex items-center justify-center gap-2"><MapPin size={14} className="text-brand" /> {place}</p>}
          </div>
          <div className="mx-auto mt-5 w-44 rounded-2xl border border-line bg-white p-3" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="mt-2 font-mono text-sm font-semibold tracking-wider">{code}</p>
          <p className="mt-1 text-xs text-muted">Show this code when the office scans for attendance.</p>
        </div>
      </section>

      <div className="space-y-6">
        <AppMenu />
        <div className="site-only"><PushCard variant="row" /></div>
        <ProfileForms name={u.name} phone={u.phone} city={u.city} country={u.country} asked={!!(await openRequestOf(user.id))} />
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton />}>
        <Profile />
      </Suspense>
    </StudentShell>
  );
}
