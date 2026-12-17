'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { staffCanSeeBatch } from '@/lib/access';
import { audit, query } from '@/lib/db';
import { batchResult, ordinal, type BatchResult, type ResultRow } from '@/lib/results';
import { siteUrl } from '@/lib/siteUrl';
import { esc, mailConfigured, sendMail } from '@/lib/mail';
import { hit, waitText } from '@/lib/rateLimit';
import type { ActionResult } from './courses';

/** Admins, or the trainer of this batch: they prepare and release its result. */
async function resultStaff(batchId: number) {
  const user = await requireUser('admin', 'trainer');
  if (!Number.isInteger(batchId) || !(await staffCanSeeBatch(user, batchId))) return null;
  return user;
}

const refresh = (batchId: number) => {
  revalidatePath(`/admin/batches/${batchId}/results`);
  revalidatePath(`/learn/${batchId}`);
  revalidatePath(`/learn/${batchId}/result`);
};

export async function setPassPercent(batchId: number, percent: number): Promise<ActionResult> {
  const admin = await resultStaff(batchId);
  if (!admin) return { ok: false, error: 'Not your batch.' };
  const p = Math.round(Number(percent));
  if (!(p >= 1 && p <= 100)) return { ok: false, error: 'Pass mark must be between 1 and 100%.' };
  await query(
    `INSERT INTO batch_results (batch_id, pass_percent) VALUES ($1, $2)
     ON CONFLICT (batch_id) DO UPDATE SET pass_percent = $2, updated_at = now()`,
    [batchId, p]
  );
  await audit(admin.id, 'pass_percent', 'batch', batchId, { percent: p });
  refresh(batchId);
  return { ok: true };
}

/** Released: students can see and print their result card. Can be taken back. */
export async function setPublished(batchId: number, published: boolean): Promise<ActionResult> {
  const admin = await resultStaff(batchId);
  if (!admin) return { ok: false, error: 'Not your batch.' };
  await query(
    `INSERT INTO batch_results (batch_id, published, published_at, published_by) VALUES ($1, $2, CASE WHEN $2 THEN now() END, $3)
     ON CONFLICT (batch_id) DO UPDATE SET published = $2, published_at = CASE WHEN $2 THEN now() ELSE batch_results.published_at END,
       published_by = $3, updated_at = now()`,
    [batchId, published, admin.id]
  );
  await audit(admin.id, published ? 'publish' : 'unpublish', 'batch_result', batchId);
  refresh(batchId);
  return { ok: true };
}

function emailHtml(r: BatchResult, row: ResultRow, link: string) {
  const cell = 'padding:8px 10px;border:1px solid #e5e7eb;';
  const lines = r.subjects
    .map((s) => {
      const m = row.marks[s.id];
      const fail = row.failed.includes(s.id);
      return `<tr><td style="${cell}" dir="auto">${esc(s.title)}</td><td style="${cell}text-align:center">${s.total}</td><td style="${cell}text-align:center">${s.passing}</td><td style="${cell}text-align:center;font-weight:bold;color:${fail ? '#dc2626' : '#111827'}">${m ?? 'Absent'}</td></tr>`;
    })
    .join('');
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:600px;margin:auto;padding:16px">
  <h2 style="margin:0 0 4px;color:#b45309">Your result: ${esc(r.course)}</h2>
  <p style="margin:0 0 16px;color:#6b7280">${esc(r.batch)}</p>
  <p dir="auto">Assalam u alaikum ${esc(row.name)},</p>
  <p>Your result has been announced.</p>
  <table style="border-collapse:collapse;width:100%;font-size:14px;margin:12px 0">
    <thead><tr style="background:#fef3c7"><th style="${cell}text-align:left">Subject</th><th style="${cell}">Total</th><th style="${cell}">Passing</th><th style="${cell}">Obtained</th></tr></thead>
    <tbody>${lines}
      <tr style="background:#f9fafb;font-weight:bold"><td style="${cell}">Total</td><td style="${cell}text-align:center">${r.total}</td><td style="${cell}"></td><td style="${cell}text-align:center">${row.obtained}</td></tr>
    </tbody>
  </table>
  <p style="font-size:15px"><b>${row.percent}%</b> · Grade <b>${row.grade}</b> · Position <b>${ordinal(row.position)}</b> of ${r.rows.length} · <b style="color:${row.passed ? '#15803d' : '#dc2626'}">${row.passed ? 'PASS' : 'FAIL'}</b></p>
  <p><a href="${esc(link)}" style="display:inline-block;background:#d97706;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">See and print your result card</a></p>
  <p style="color:#6b7280;font-size:12px">Passing marks are ${r.passPercent}% of each subject. Al Midrar Institute</p>
</div>`;
}

function emailText(r: BatchResult, row: ResultRow, link: string) {
  const lines = r.subjects.map((s) => `${s.title}: ${row.marks[s.id] ?? 'Absent'} / ${s.total}`).join('\n');
  return `Assalam u alaikum ${row.name},\n\nYour result for ${r.course} (${r.batch}) has been announced.\n\n${lines}\nTotal: ${row.obtained} / ${r.total}\n${row.percent}% · Grade ${row.grade} · Position ${ordinal(row.position)} · ${row.passed ? 'PASS' : 'FAIL'}\n\nResult card: ${link}\n\nAl Midrar Institute`;
}

/** Emails every student (or the chosen ones) their marks. Only after the result is released. */
export async function emailResults(batchId: number, userIds?: number[]): Promise<ActionResult & { sent?: number; failed?: number }> {
  const admin = await resultStaff(batchId);
  if (!admin) return { ok: false, error: 'Not your batch.' };
  if (!mailConfigured()) return { ok: false, error: 'Email is not set up on this site yet (SMTP_USER and SMTP_PASS).' };
  const v = await hit('resultEmail', admin.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const r = await batchResult(batchId);
  if (!r) return { ok: false, error: 'Batch not found.' };
  if (!r.published) return { ok: false, error: 'Release the result first, so the link in the email opens.' };

  const base = await siteUrl();
  const link = `${base}/learn/${batchId}/result`;

  const want = userIds?.length ? new Set(userIds.map(Number)) : null;
  let sent = 0;
  let failed = 0;
  for (const row of r.rows) {
    if (want && !want.has(row.userId)) continue;
    try {
      await sendMail(row.email, `Your result: ${r.course} (${r.batch})`, emailHtml(r, row, link), emailText(r, row, link));
      sent++;
      await query('INSERT INTO result_emails (batch_id, user_id, ok, sent_by) VALUES ($1, $2, true, $3)', [batchId, row.userId, admin.id]);
    } catch (e) {
      failed++;
      const msg = (e as Error).message?.slice(0, 300) ?? 'failed';
      await query('INSERT INTO result_emails (batch_id, user_id, ok, error, sent_by) VALUES ($1, $2, false, $3, $4)', [batchId, row.userId, msg, admin.id]);
    }
  }
  await audit(admin.id, 'email', 'batch_result', batchId, { sent, failed });
  refresh(batchId);
  return { ok: true, sent, failed };
}
