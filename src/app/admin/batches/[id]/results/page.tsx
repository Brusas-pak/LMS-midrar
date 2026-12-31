import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { staffCanSeeBatch, staffSubjects } from '@/lib/access';
import { query } from '@/lib/db';
import { batchResult } from '@/lib/results';
import { mailConfigured } from '@/lib/mail';
import { ResultsBoard } from './ResultsBoard';

export const metadata = { title: 'Results' };

async function Content({ params, searchParams }: PageProps<'/admin/batches/[id]/results'>) {
  const user = await requireUser('admin', 'trainer');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || !(await staffCanSeeBatch(user, id))) notFound();
  // The subject the person came from, only for the way back.
  const from = Number((await searchParams).subject);
  const keep = Number.isInteger(from) && from > 0 ? `subject=${from}` : '';
  const mine = await staffSubjects(user, id);
  const r = await batchResult(id, mine.all ? null : mine.ids);
  if (!r) notFound();
  // Last email per student, so the office sees who has been told.
  const mails = await query<{ user_id: string; ok: boolean; created_at: string }>(
    `SELECT DISTINCT ON (user_id) user_id, ok, created_at::text AS created_at FROM result_emails
      WHERE batch_id = $1 ORDER BY user_id, id DESC`,
    [id]
  );
  const lastMail: Record<number, { ok: boolean; at: string }> = {};
  for (const m of mails) lastMail[Number(m.user_id)] = { ok: m.ok, at: m.created_at };
  return (
    <>
      <Link href={`/admin/batches/${id}${keep && `?${keep}`}`} className="site-only no-print mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> {r.batch}
      </Link>
      {!mine.all && <p className="no-print mb-3 text-sm text-muted">Marks of your own subject only. The office releases the full result.</p>}
      {/* A trainer gets the sheet without students' emails (contact details are for the office only). */}
      <ResultsBoard result={user.role === 'admin' ? r : { ...r, rows: r.rows.map((x) => ({ ...x, email: '' })) }} canEdit={mine.all} mailReady={mailConfigured()} lastMail={lastMail} />
    </>
  );
}

export default function ResultsPage(props: PageProps<'/admin/batches/[id]/results'>) {
  return (
    <div className="mx-auto max-w-[1680px]">
      <Suspense fallback={<Skeleton shape="report" />}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}
