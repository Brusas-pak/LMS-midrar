'use server';

import { normalizePhone, PHONE_ERROR } from '@/lib/phone';
import { notify } from '@/lib/push';
import { tellStudents } from '@/lib/studentUpdates';
import crypto from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { audit, query, queryOne } from '@/lib/db';
import { IMAGE_KEY, statFile } from '@/lib/storage';
import { hit, waitText } from '@/lib/rateLimit';
import { DEFAULT_FIELDS, cleanFields } from '@/lib/certificateFields';
import type { ActionResult } from './courses';

const refreshAdmin = (templateId?: number) => {
  revalidatePath('/admin/certificates');
  if (templateId) revalidatePath(`/admin/certificates/${templateId}`);
};

const cleanTitle = (t: string) => String(t || '').trim().replace(/\s+/g, ' ').slice(0, 120);

/** "AM-7KQ2-9XHD": no 0/O or 1/I, so it can be read off paper. */
function newCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.randomBytes(8);
  const s = [...b].map((x) => abc[x % abc.length]).join('');
  return `AM-${s.slice(0, 4)}-${s.slice(4)}`;
}

// ── Templates (admin) ───────────────────────────────────────────────────────

export async function createTemplate(title: string, imageKey: string, width: number, height: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const t = cleanTitle(title);
  if (!t) return { ok: false, error: 'Give the template a name.' };
  if (!IMAGE_KEY.test(imageKey) || (await statFile(imageKey)) === null) return { ok: false, error: 'Upload the certificate picture again.' };
  const w = Math.round(Number(width));
  const h = Math.round(Number(height));
  if (!(w >= 200 && w <= 10000 && h >= 200 && h <= 10000)) return { ok: false, error: 'The picture size could not be read. Use a JPG or PNG.' };
  const row = await queryOne<{ id: string }>(
    `INSERT INTO certificate_templates (title, image_key, width, height, fields, created_by)
     VALUES ($1, $2, $3, $4, $5::text::jsonb, $6) RETURNING id`,
    [t, imageKey, w, h, JSON.stringify(DEFAULT_FIELDS), admin.id]
  );
  const id = Number(row!.id);
  await audit(admin.id, 'create', 'certificate_template', id, { title: t });
  refreshAdmin();
  return { ok: true, id };
}

export async function saveTemplate(id: number, title: string, fields: unknown): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const t = cleanTitle(title);
  if (!t) return { ok: false, error: 'Give the template a name.' };
  const r = await query(
    'UPDATE certificate_templates SET title = $2, fields = $3::text::jsonb WHERE id = $1 AND NOT archived RETURNING id',
    [id, t, JSON.stringify(cleanFields(fields))]
  );
  if (!r.length) return { ok: false, error: 'Template not found.' };
  await audit(admin.id, 'update', 'certificate_template', id, { title: t });
  refreshAdmin(id);
  return { ok: true };
}

export async function archiveTemplate(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  await query('UPDATE certificate_templates SET archived = true WHERE id = $1', [id]);
  await audit(admin.id, 'archive', 'certificate_template', id);
  refreshAdmin(id);
  return { ok: true };
}

// ── Issuing (admin) ─────────────────────────────────────────────────────────

/** Gives the template's certificate to chosen students of a batch. Students who already have it are skipped. */
export async function issueCertificates(
  templateId: number,
  batchId: number,
  userIds: number[],
  courseText: string,
  issuedOn: string
): Promise<ActionResult & { issued?: number; skipped?: number }> {
  const admin = await requireUser('admin');
  {
    const v = await hit('importCsv', admin.id);
    if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  }
  const tpl = await queryOne('SELECT id FROM certificate_templates WHERE id = $1 AND NOT archived', [templateId]);
  if (!tpl) return { ok: false, error: 'Template not found.' };
  const ids = [...new Set((userIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 2000);
  if (!ids.length) return { ok: false, error: 'Pick at least one student.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(issuedOn))) return { ok: false, error: 'Pick the date for the certificate.' };
  const course = String(courseText || '').trim().replace(/\s+/g, ' ').slice(0, 200);

  // Only students really enrolled in this batch.
  const students = await query<{ id: string; name: string }>(
    `SELECT u.id, u.name FROM enrollments e JOIN users u ON u.id = e.user_id
      WHERE e.batch_id = $1 AND u.role = 'student' AND u.id = ANY($2::bigint[])`,
    [batchId, ids]
  );
  let issued = 0;
  const got: number[] = [];
  for (const s of students) {
    for (let tries = 0; tries < 3; tries++) {
      try {
        const r = await query(
          `INSERT INTO certificates (template_id, user_id, batch_id, name_text, course_text, issued_on, code, issued_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (template_id, user_id) WHERE NOT revoked DO NOTHING RETURNING id`,
          [templateId, s.id, batchId, s.name.trim(), course, issuedOn, newCode(), admin.id]
        );
        issued += r.length;
        if (r.length) got.push(Number(s.id));
        break;
      } catch (e) {
        // A code clash is the only expected error (1 in a trillion): try a new code.
        if (tries === 2) throw e;
      }
    }
  }
  await audit(admin.id, 'issue', 'certificate', templateId, { batchId, issued, asked: ids.length });
  await notify(got, { title: 'Your certificate is ready', body: 'Open My certificates to download it.', url: '/dashboard/certificates', tag: `cert-${templateId}` });
  refreshAdmin(templateId);
  revalidatePath('/dashboard/certificates');
  return { ok: true, issued, skipped: ids.length - issued };
}

/** Fixes the name printed on one certificate (a typo, or the student's full name). */
export async function renameCertificate(id: number, name: string): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const n = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!n) return { ok: false, error: 'Write the name.' };
  const r = await query<{ template_id: string; user_id: string }>('UPDATE certificates SET name_text = $2 WHERE id = $1 RETURNING template_id, user_id', [id, n]);
  if (!r.length) return { ok: false, error: 'Certificate not found.' };
  await audit(admin.id, 'rename', 'certificate', id, { name: n });
  await tellStudents([Number(r[0].user_id)], { about: `cert-name-${id}`, cat: 'result', title: 'Name corrected on your certificate', body: 'Download it again to get the new one.', url: '/dashboard/certificates' });
  refreshAdmin(Number(r[0].template_id));
  revalidatePath('/dashboard/certificates');
  return { ok: true };
}

/** A revoked certificate shows as not valid on the verify page. It can be restored. */
export async function setCertificateRevoked(id: number, revoked: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  try {
    const r = await query<{ template_id: string; user_id: string }>('UPDATE certificates SET revoked = $2 WHERE id = $1 RETURNING template_id, user_id', [id, revoked]);
    if (!r.length) return { ok: false, error: 'Certificate not found.' };
    await audit(admin.id, revoked ? 'revoke' : 'restore', 'certificate', id);
    await tellStudents([Number(r[0].user_id)], { about: `cert-${id}`, cat: 'result', url: '/dashboard/certificates', ...(revoked
      ? { title: 'A certificate was taken back', body: 'It is not valid now. Ask the office in the Help center if this looks wrong.' }
      : { title: 'Your certificate is valid again', body: 'You can download it from My certificates.' }) });
    refreshAdmin(Number(r[0].template_id));
  } catch {
    return { ok: false, error: 'This student already has a newer copy of the certificate.' };
  }
  revalidatePath('/dashboard/certificates');
  return { ok: true };
}

// ── Printed copies ─────────────────────────────────────────────────────────

export type HardCopyInput = { fullName: string; phone: string; address: string; city: string; country: string; lat?: number | null; lng?: number | null };

export async function requestHardCopy(certificateId: number, input: HardCopyInput): Promise<ActionResult> {
  const user = await requireUser('student');
  {
    const v = await hit('examStartSubmit', user.id);
    if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  }
  const t = (v: unknown, max: number) => String(v || '').trim().replace(/\s+/g, ' ').slice(0, max);
  const fullName = t(input.fullName, 120);
  const phone = normalizePhone(String(input.phone ?? ''));
  const address = String(input.address || '').trim().slice(0, 500);
  const city = t(input.city, 80);
  const country = t(input.country, 80) || 'Pakistan';
  if (!fullName || !address || !city) return { ok: false, error: 'Fill in your name, address and city.' };
  if (!phone) return { ok: false, error: PHONE_ERROR };
  // Map pin: both numbers in range, rounded to ~10 cm, or none at all.
  const la = Number(input.lat), lo = Number(input.lng);
  const pin = input.lat != null && input.lng != null && Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180
    ? { lat: Math.round(la * 1e6) / 1e6, lng: Math.round(lo * 1e6) / 1e6 } : null;

  const cert = await queryOne('SELECT id FROM certificates WHERE id = $1 AND user_id = $2 AND NOT revoked', [certificateId, user.id]);
  if (!cert) return { ok: false, error: 'Certificate not found.' };
  try {
    const row = await queryOne<{ id: string }>(
      `INSERT INTO certificate_requests (certificate_id, user_id, full_name, phone, address, city, country, lat, lng)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [certificateId, user.id, fullName, phone, address, city, country, pin?.lat ?? null, pin?.lng ?? null]
    );
    await audit(user.id, 'request', 'certificate_request', Number(row!.id));
  } catch {
    return { ok: false, error: 'You have already asked for a printed copy of this certificate.' };
  }
  revalidatePath('/dashboard/certificates');
  revalidatePath('/admin/certificates');
  return { ok: true };
}

export async function cancelHardCopy(requestId: number): Promise<ActionResult> {
  const user = await requireUser('student');
  const r = await query(
    "UPDATE certificate_requests SET status = 'cancelled', updated_at = now() WHERE id = $1 AND user_id = $2 AND status = 'pending' RETURNING id",
    [requestId, user.id]
  );
  if (!r.length) return { ok: false, error: 'This request is already being printed and cannot be cancelled here.' };
  await audit(user.id, 'cancel', 'certificate_request', requestId);
  revalidatePath('/dashboard/certificates');
  revalidatePath('/admin/certificates');
  return { ok: true };
}

export async function setRequestStatus(requestId: number, status: 'pending' | 'printed' | 'posted' | 'cancelled', note: string): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (!['pending', 'printed', 'posted', 'cancelled'].includes(status)) return { ok: false, error: 'Unknown status.' };
  try {
    const r = await query<{ user_id: string; was: string }>(
      `WITH o AS (SELECT id, status FROM certificate_requests WHERE id = $1 FOR UPDATE)
       UPDATE certificate_requests r SET status = $2, note = $3, updated_at = now() FROM o WHERE r.id = o.id RETURNING r.user_id, o.status AS was`,
      [requestId, status, String(note || '').trim().slice(0, 300)]
    );
    if (!r.length) return { ok: false, error: 'Request not found.' };
    if (status !== r[0].was) {
      const words = {
        pending: { title: 'Printed copy: request received', body: 'The office has your request for a printed certificate.' },
        printed: { title: 'Your certificate is printed', body: 'It will be posted to you soon.' },
        posted: { title: 'Printed copy posted', body: 'Your certificate is on its way. See the tracking number.' },
        cancelled: { title: 'Printed copy cancelled', body: 'Your request for a printed certificate was cancelled.' },
      }[status];
      // "Posted" has its own reminder on the dashboard.
      if (status === 'posted') await notify([Number(r[0].user_id)], { ...words, url: '/dashboard/certificates', tag: `post-${requestId}` });
      else await tellStudents([Number(r[0].user_id)], { ...words, about: `post-${requestId}`, cat: 'result', url: '/dashboard/certificates' });
    }
  } catch {
    return { ok: false, error: 'Another open request for this certificate exists.' };
  }
  await audit(admin.id, 'status', 'certificate_request', requestId, { status });
  revalidatePath('/admin/certificates');
  revalidatePath(`/admin/certificates/requests/${requestId}`);
  revalidatePath('/dashboard/certificates');
  return { ok: true };
}
