import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AlertTriangle, ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { queryOne } from '@/lib/db';
import { cleanFields } from '@/lib/certificateFields';
import { siteUrl } from '@/lib/siteUrl';
import { PrintCopy } from './PrintCopy';
import { RequestSteps } from '../../RequestSteps';

export const metadata = { title: 'Print certificate' };

async function Content({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('admin');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const r = await queryOne<{
    id: string; status: 'pending' | 'printed' | 'posted' | 'cancelled'; note: string; full_name: string; phone: string; address: string; city: string; country: string;
    name_text: string; course_text: string; issued_on: string; code: string; revoked: boolean; student: string;
    title: string; image_key: string; width: number; height: number; fields: unknown;
  }>(
    `SELECT r.id, r.status, r.note, r.full_name, r.phone, r.address, r.city, r.country,
            c.name_text, c.course_text, c.issued_on::text AS issued_on, c.code, c.revoked, u.name AS student,
            t.title, t.image_key, t.width, t.height, t.fields
       FROM certificate_requests r
       JOIN certificates c ON c.id = r.certificate_id
       JOIN certificate_templates t ON t.id = c.template_id
       JOIN users u ON u.id = r.user_id
      WHERE r.id = $1`,
    [id]
  );
  if (!r) notFound();
  const differs = r.full_name.trim().toLowerCase() !== r.name_text.trim().toLowerCase();
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Printed copy for {r.student}</h1>
          <p className="text-sm text-muted">{r.title} · <span className="font-mono">{r.code}</span></p>
        </div>
        <RequestSteps id={Number(r.id)} status={r.status} note={r.note} />
      </div>
      {r.revoked && (
        <p className="mb-4 flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
          <AlertTriangle size={16} /> This certificate was revoked. Do not print it; cancel the request.
        </p>
      )}
      {differs && (
        <p className="mb-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>
            The student asked for “{r.full_name}” on the copy, but the certificate was issued to “{r.name_text}”. The copy is printed
            with the issued name, so it matches the verify page. To change the name, issue a corrected certificate first.
          </span>
        </p>
      )}
      <PrintCopy
        title={r.title}
        name={r.name_text}
        course={r.course_text}
        issuedOn={r.issued_on}
        code={r.code}
        verifyUrl={`${await siteUrl()}/verify/${r.code}`}
        template={{ imageKey: r.image_key, width: r.width, height: r.height, fields: cleanFields(r.fields) }}
        label={{ fullName: r.full_name, phone: r.phone, address: r.address, city: r.city, country: r.country }}
      />
    </>
  );
}

export default function PrintRequestPage(props: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto max-w-[1400px]">
      <Link href="/admin/certificates" className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Certificates
      </Link>
      <Suspense fallback={<Skeleton shape="editor" />}>
        <Content params={props.params} />
      </Suspense>
    </div>
  );
}
