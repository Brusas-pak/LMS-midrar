import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { CertificatesHome, type RequestRow, type TemplateCard } from './CertificatesHome';

export const metadata = { title: 'Certificates' };

async function Content() {
  const user = await requireUser('admin');
  const templates = await query<{ id: string; title: string; image_key: string; issued: string }>(
    `SELECT t.id, t.title, t.image_key,
            (SELECT COUNT(*) FROM certificates c WHERE c.template_id = t.id AND NOT c.revoked) AS issued
       FROM certificate_templates t WHERE NOT t.archived ORDER BY t.id DESC`
  );
  // Postal addresses and phone numbers: admins only, not trainers.
  const requests = user.role !== 'admin' ? [] : await query<{
    id: string; status: RequestRow['status']; note: string; full_name: string; phone: string; address: string; city: string; country: string; lat: string | null; lng: string | null;
    created_at: string; code: string; template: string; student: string;
  }>(
    `SELECT r.id, r.status, r.note, r.full_name, r.phone, r.address, r.city, r.country, r.lat::text, r.lng::text, r.created_at,
            c.code, t.title AS template, u.name AS student
       FROM certificate_requests r
       JOIN certificates c ON c.id = r.certificate_id
       JOIN certificate_templates t ON t.id = c.template_id
       JOIN users u ON u.id = r.user_id
      ORDER BY (r.status IN ('pending', 'printed')) DESC, r.created_at DESC
      LIMIT 300`
  );
  return (
    <CertificatesHome
      canEdit={user.role === 'admin'}
      templates={templates.map<TemplateCard>((t) => ({ id: Number(t.id), title: t.title, imageKey: t.image_key, issued: Number(t.issued) }))}
      requests={requests.map<RequestRow>((r) => ({
        id: Number(r.id), status: r.status, note: r.note, fullName: r.full_name, phone: r.phone,
        address: r.address, city: r.city, country: r.country, pin: r.lat && r.lng ? `${Number(r.lat)},${Number(r.lng)}` : null, createdAt: String(r.created_at), code: r.code, template: r.template, student: r.student,
      }))}
    />
  );
}

export default function CertificatesPage() {
  return (
    <div className="mx-auto max-w-[1680px]">
      <h1 className="site-only text-2xl font-bold tracking-tight">Certificates</h1>
      <p className="mt-1 text-sm text-muted">
        Upload a designed certificate without a name, mark where the name and date go, then give it to students of a batch.
      </p>
      <Suspense fallback={<div className="mt-6"><Skeleton shape="designs" /></div>}>
        <Content />
      </Suspense>
    </div>
  );
}
