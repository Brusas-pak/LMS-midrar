import { Suspense } from 'react';
import Link from 'next/link';
import { Skeleton } from '@/components/Skeleton';
import { requireUser } from '@/lib/auth';
import { askHours, pickers, savedTimetable } from '@/lib/timetable';
import { loadState } from '@/lib/whatsappAgent';
import { TimetableEditor } from './TimetableEditor';

export const metadata = { title: 'Timetable' };

async function Body() {
  await requireUser('admin');
  const saved = await savedTimetable();
  const [pick, hours, wa] = await Promise.all([pickers(saved?.rows ?? []), askHours(), loadState()]);
  return <TimetableEditor key={saved?.id ?? 0} saved={saved} pick={pick} hours={hours} linked={!!wa.owner} />;
}

export default function TimetablePage() {
  return (
    <div className="mx-auto max-w-[1180px]">
      <div className="site-only mb-4">
        <Link href="/admin/schedule" className="text-sm font-semibold text-brand-dark hover:underline">Daily schedule</Link>
        <h1 className="mt-1 text-xl font-bold tracking-tight">Timetable</h1>
      </div>
      <Suspense fallback={<Skeleton shape="timetable" />}>
        <Body />
      </Suspense>
    </div>
  );
}
