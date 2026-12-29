import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Search } from 'lucide-react';
import { queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { staffCanSeeBatch, staffCanSeeSubject } from '@/lib/access';

export const metadata = { title: 'Find by ID' };

/**
 * Find anything by its ID: C-425 (content), SE-12 (section), S-77 (subject), B-43 (batch), CR-9 (course).
 * A plain number is read as content. Archived (deleted) content is still found, so the office can say what it was.
 * Trainers only find what is in their own subjects.
 */
type Hit = { kind: string; title: string; batch_id: string; subject_id: string | null; archived: boolean; extra: string; created_at: string | null };

function parse(q: string): { type: 'C' | 'SE' | 'S' | 'B' | 'CR'; id: number } | null {
  const m = /^\s*(c|se|s|b|cr)?\s*[-#:]?\s*(\d{1,12})\s*$/i.exec(q);
  if (!m) return null;
  const id = Number(m[2]);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return { type: (m[1]?.toUpperCase() ?? 'C') as 'C' | 'SE' | 'S' | 'B' | 'CR', id };
}

async function look(type: string, id: number): Promise<Hit | null> {
  if (type === 'C')
    return queryOne<Hit>(
      `SELECT a.kind, a.title, s.batch_id, s.id AS subject_id, (a.archived OR x.archived OR s.archived) AS archived,
              COALESCE(a.file_name, a.url, '') AS extra, a.created_at::text
         FROM activities a JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id WHERE a.id = $1`,
      [id]
    );
  if (type === 'SE')
    return queryOne<Hit>(
      `SELECT 'section' AS kind, x.title, s.batch_id, s.id AS subject_id, (x.archived OR s.archived) AS archived, '' AS extra, NULL AS created_at
         FROM sections x JOIN subjects s ON s.id = x.subject_id WHERE x.id = $1`,
      [id]
    );
  if (type === 'S')
    return queryOne<Hit>(`SELECT 'subject' AS kind, title, batch_id, id AS subject_id, archived, '' AS extra, NULL AS created_at FROM subjects WHERE id = $1`, [id]);
  if (type === 'B')
    return queryOne<Hit>(`SELECT 'batch' AS kind, title, id AS batch_id, NULL AS subject_id, archived, '' AS extra, NULL AS created_at FROM batches WHERE id = $1`, [id]);
  return null;
}

async function Result({ q }: { q: string }) {
  const user = await requireUser('admin', 'trainer');
  if (!q.trim()) return null;
  const p = parse(q.slice(0, 40));
  if (!p) return <p className="card p-4 text-sm text-muted">Write an ID like C-425, SE-12, S-77, B-43 or CR-9.</p>;
  if (p.type === 'CR') {
    if (user.role !== 'admin') return <p className="card p-4 text-sm text-muted">Not found.</p>;
    const c = await queryOne<{ title: string }>('SELECT title FROM courses WHERE id = $1 AND NOT archived', [p.id]);
    return c ? <p className="card p-4 text-sm">Course: <b>{c.title}</b>. Open it in <Link className="text-brand-dark underline" href="/admin/courses">Course Management</Link>.</p> : <p className="card p-4 text-sm text-muted">Not found.</p>;
  }
  const hit = await look(p.type, p.id);
  if (!hit || !(hit.subject_id ? await staffCanSeeSubject(user, Number(hit.subject_id)) : await staffCanSeeBatch(user, Number(hit.batch_id)))) return <p className="card p-4 text-sm text-muted">Nothing has the ID {p.type}-{p.id}.</p>;
  const batch = await queryOne<{ title: string; course: string }>(
    'SELECT b.title, c.title AS course FROM batches b JOIN courses c ON c.id = b.course_id WHERE b.id = $1',
    [hit.batch_id]
  );
  let section = p.type === 'SE' ? p.id : null;
  if (p.type === 'C') section = Number((await queryOne<{ section_id: string }>('SELECT section_id FROM activities WHERE id = $1', [p.id]))?.section_id) || null;
  const anchor = p.type === 'C' ? `#c-${p.id}` : section ? `#se-${section}` : '';
  const href = `/admin/batches/${hit.batch_id}${hit.subject_id ? `?subject=${hit.subject_id}&edit=0${section ? `&open=${section}` : ''}` : ''}${anchor}`;
  if (!hit.archived) redirect(href);
  return (
    <div className="card space-y-1 p-4 text-sm">
      <p>
        <b>{hit.title}</b> ({hit.kind}) was removed. It is kept in the archive.
      </p>
      <p className="text-muted">
        {batch ? `${batch.course} · ${batch.title}` : ''}
        {hit.created_at ? ` · added ${hit.created_at.slice(0, 10)}` : ''}
        {hit.extra && hit.kind !== 'link' ? ` · file: ${hit.extra}` : ''}
      </p>
      <p className="text-muted">To bring it back, ask the developer with this ID ({p.type}-{p.id}).</p>
    </div>
  );
}

async function Body({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  return (
    <>
      <form action="/admin/find" className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input name="q" defaultValue={String(q).slice(0, 40)} placeholder="e.g. C-425" className="input pl-8" autoFocus maxLength={40} />
      </form>
      <Result q={String(q)} />
    </>
  );
}

export default function FindPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return (
    <div className="max-w-xl space-y-4">
      <div>
        <h1 className="site-only text-xl font-bold tracking-tight">Find by ID</h1>
        <p className="text-sm text-muted">Every item has an ID: C- content, SE- section, S- subject, B- batch, CR- course. Click an ID chip to copy it.</p>
      </div>
      <Suspense fallback={<Skeleton shape="rows" label="Looking…" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
