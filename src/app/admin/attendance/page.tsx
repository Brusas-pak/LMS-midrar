import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { TEACHES } from '@/lib/access';
import { Scanner } from './Scanner';

export const metadata = { title: 'QR attendance' };

async function Body() {
  const user = await requireUser('admin', 'trainer');
  const batches = await query<{ id: string; course: string; title: string }>(
    `SELECT b.id, c.title AS course, b.title FROM batches b JOIN courses c ON c.id = b.course_id
      WHERE NOT b.archived AND NOT c.archived AND b.status IN ('published', 'coming_soon', 'private')
        ${user.role === 'admin' ? '' : `AND ${TEACHES}`}
      ORDER BY c.title, b.id DESC`,
    user.role === 'admin' ? [] : [user.id]
  );
  return <Scanner batches={batches.map((b) => ({ id: Number(b.id), label: `${b.course} · ${b.title}` }))} />;
}

export default function AttendancePage() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="site-only text-xl font-bold tracking-tight">QR attendance</h1>
      <p className="mb-5 text-sm text-muted">
        Choose the batch, then point the camera at the QR on the student&rsquo;s card (Profile page in their account). Each student is marked once a day.
      </p>
      <Suspense fallback={<Skeleton shape="scanner" />}>
        <Body />
      </Suspense>
    </div>
  );
}
