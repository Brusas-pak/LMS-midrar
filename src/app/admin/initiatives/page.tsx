import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { Initiatives, type Initiative } from './Initiatives';

export const metadata = { title: 'Welfare initiatives' };

async function Content() {
  const user = await requireUser('admin', 'trainer');
  const rows = await query<{ id: string; title: string; summary: string; details: string; image_key: string | null; link_url: string | null; visible: boolean }>(
    'SELECT id, title, summary, details, image_key, link_url, visible FROM initiatives WHERE NOT archived ORDER BY sort, id'
  );
  const list: Initiative[] = rows.map((r) => ({
    id: Number(r.id), title: r.title, summary: r.summary, details: r.details, imageKey: r.image_key, linkUrl: r.link_url ?? '', visible: r.visible,
  }));
  return <Initiatives rows={list} canEdit={user.role === 'admin'} />;
}

export default function InitiativesPage() {
  return (
    <div className="mx-auto max-w-[1680px]">
      <h1 className="text-2xl font-bold tracking-tight">Welfare initiatives</h1>
      <p className="mt-1 text-sm text-muted">Shown to students as a slider on their My Courses page. Kept separate from courses and batches.</p>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </div>
  );
}
