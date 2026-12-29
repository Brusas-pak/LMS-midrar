import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { query, queryOne } from '@/lib/db';
import { cleanFields } from '@/lib/certificateFields';
import { TemplateEditor, type BatchPick, type Issued } from './TemplateEditor';

export const metadata = { title: 'Certificate template' };

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser('admin');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const t = await queryOne<{ id: string; title: string; image_key: string; width: number; height: number; fields: unknown }>(
    'SELECT id, title, image_key, width, height, fields FROM certificate_templates WHERE id = $1 AND NOT archived',
    [id]
  );
  if (!t) notFound();

  const students = await query<{ batch_id: string; batch: string; course: string; user_id: string; name: string; email: string; has: boolean }>(
    `SELECT b.id AS batch_id, b.title AS batch, c.title AS course, u.id AS user_id, u.name, u.email,
            EXISTS (SELECT 1 FROM certificates x WHERE x.template_id = $1 AND x.user_id = u.id AND NOT x.revoked) AS has
       FROM batches b
       JOIN courses c ON c.id = b.course_id
       JOIN enrollments e ON e.batch_id = b.id
       JOIN users u ON u.id = e.user_id AND u.role = 'student'
      WHERE NOT b.archived
      ORDER BY b.id DESC, u.name`,
    [id]
  );
  const batches = new Map<number, BatchPick>();
  for (const s of students) {
    const b = Number(s.batch_id);
    if (!batches.has(b)) batches.set(b, { id: b, title: s.batch, course: s.course, students: [] });
    batches.get(b)!.students.push({ id: Number(s.user_id), name: s.name, email: s.email, has: s.has });
  }

  const issued = await query<{ id: string; name_text: string; course_text: string; issued_on: string; code: string; revoked: boolean; batch: string | null; email: string }>(
    `SELECT x.id, x.name_text, x.course_text, x.issued_on::text AS issued_on, x.code, x.revoked, b.title AS batch, u.email
       FROM certificates x JOIN users u ON u.id = x.user_id LEFT JOIN batches b ON b.id = x.batch_id
      WHERE x.template_id = $1 ORDER BY x.revoked, x.id DESC LIMIT 2000`,
    [id]
  );

  return (
    <TemplateEditor
      canEdit={user.role === 'admin'}
      template={{ id, title: t.title, imageKey: t.image_key, width: t.width, height: t.height, fields: cleanFields(t.fields) }}
      batches={[...batches.values()]}
      issued={issued.map<Issued>((r) => ({
        id: Number(r.id), name: r.name_text, course: r.course_text, issuedOn: r.issued_on, code: r.code, revoked: r.revoked, batch: r.batch ?? '', email: r.email,
      }))}
    />
  );
}

export default function TemplatePage(props: PageProps<'/admin/certificates/[id]'>) {
  return (
    <div className="mx-auto max-w-[1680px]">
      <Link href="/admin/certificates" className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Certificates
      </Link>
      <Suspense fallback={<Skeleton shape="editor" />}>
        <Content params={props.params} />
      </Suspense>
    </div>
  );
}
