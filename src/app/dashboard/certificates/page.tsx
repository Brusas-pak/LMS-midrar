import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { cleanFields } from '@/lib/certificateFields';
import { StudentShell } from '@/components/StudentShell';
import { MyCertificates, type MyCert, type RequestStatus } from './MyCertificates';

export const metadata = { title: 'My certificates' };

async function List() {
  const user = await requireUser('student');
  const rows = await query<{
    id: string; name_text: string; course_text: string; issued_on: string; code: string;
    title: string; image_key: string; width: number; height: number; fields: unknown;
    req_id: string | null; req_status: RequestStatus; req_note: string | null;
  }>(
    `SELECT c.id, c.name_text, c.course_text, c.issued_on::text AS issued_on, c.code,
            t.title, t.image_key, t.width, t.height, t.fields,
            r.id AS req_id, r.status AS req_status, r.note AS req_note
       FROM certificates c
       JOIN certificate_templates t ON t.id = c.template_id
       LEFT JOIN LATERAL (
         SELECT id, status, note FROM certificate_requests x WHERE x.certificate_id = c.id ORDER BY (x.status <> 'cancelled') DESC, x.id DESC LIMIT 1
       ) r ON true
      WHERE c.user_id = $1 AND NOT c.revoked
      ORDER BY c.issued_on DESC, c.id DESC`,
    [user.id]
  );
  const certs: MyCert[] = rows.map((r) => ({
    id: Number(r.id), name: r.name_text, course: r.course_text, issuedOn: r.issued_on, code: r.code, title: r.title,
    template: { imageKey: r.image_key, width: r.width, height: r.height, fields: cleanFields(r.fields) },
    request: r.req_id ? { id: Number(r.req_id), status: r.req_status, note: r.req_note ?? '' } : null,
  }));
  return <MyCertificates certs={certs} />;
}

export default function CertificatesPage() {
  return (
    <StudentShell>
      <Link href="/dashboard" className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> My courses
      </Link>
      <h1 className="site-only text-2xl font-bold tracking-tight">My certificates</h1>
      <p className="mt-1 text-sm text-muted">Download them as PDF, or ask for a printed copy to be posted to you.</p>
      <Suspense fallback={<div className="mt-6"><Skeleton shape="papers" /></div>}>
        <List />
      </Suspense>
    </StudentShell>
  );
}
