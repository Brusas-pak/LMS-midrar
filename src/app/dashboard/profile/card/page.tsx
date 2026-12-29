import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { Skeleton } from '@/components/Skeleton';
import { StudentShell } from '@/components/StudentShell';
import { UserAvatar } from '@/components/UserAvatar';
import { cardQr } from '../cardQr';

export const metadata = { title: 'Attendance code' };

async function Card() {
  const user = await requireUser('student');
  const { code, svg } = await cardQr(user.id);
  return (
    <section className="card mx-auto mt-3 flex max-w-sm flex-col items-center px-5 py-7 text-center">
      <UserAvatar id={user.id} name={user.name} photo={user.photo} className="h-16 w-16 text-xl" />
      <h1 className="mt-3 text-xl font-bold tracking-tight" dir="auto">{user.name}</h1>
      <div className="mt-5 w-60 max-w-full rounded-3xl border border-line bg-white p-4" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="mt-3 font-mono text-sm font-semibold tracking-wider">{code}</p>
      <p className="mt-2 text-sm text-muted">Show this when the office scans for attendance.</p>
    </section>
  );
}

export default function CardPage() {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton shape="idcard" />}>
        <Card />
      </Suspense>
    </StudentShell>
  );
}
