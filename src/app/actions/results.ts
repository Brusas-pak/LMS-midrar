'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { staffCanSeeBatch, staffSubjects } from '@/lib/access';
import { audit, query } from '@/lib/db';
import { batchResult, ordinal, type BatchResult, type ResultRow } from '@/lib/results';
import { siteUrl } from '@/lib/siteUrl';
import { esc, mailConfigured, sendMail } from '@/lib/mail';
import { notifyOnce } from '@/lib/push';
import { emailButton, emailPage, emailSmall, greeting } from '@/lib/emailLayout';
import { hit, waitText } from '@/lib/rateLimit';
import type { ActionResult } from './courses';

/** Admins, or a trainer who teaches every subject of this batch: they prepare and release its result (it holds all subjects' marks). */
async function resultStaff(batchId: number) {
  const user = await requireUser('admin', 'trainer');
  if (!Number.isInteger(batchId) || !(await staffCanSeeBatch(user, batchId)) || !(await staffSubjects(user, batchId)).all) return null;
  return user;
}

const refresh = (batchId: number) => {
  revalidatePath(`/admin/batches/${batchId}/results`);
  revalidatePath(`/learn/${batchId}`);
  revalidatePath(`/learn/${batchId}/result`);
};

export async function setPassPercent(batchId: number, percent: number): Promise<ActionResult> {
  const admin = await resultStaff(batchId);
  if (!admin) return { ok: false, error: 'Only the office can do this for this batch.' };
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
  if (!admin) return { ok: false, error: 'Only the office can do this for this batch.' };
  await query(
    `INSERT INTO batch_results (batch_id, published, published_at, published_by) VALUES ($1, $2, CASE WHEN $2 THEN now() END, $3)
     ON CONFLICT (batch_id) DO UPDATE SET published = $2, published_at = CASE WHEN $2 THEN now() ELSE batch_results.published_at END,
       published_by = $3, updated_at = now()`,
    [batchId, published, admin.id]
  );
  await audit(admin.id, published ? 'publish' : 'unpublish', 'batch_result', batchId);
  if (published) {
    // Once per batch release: students enrolled in this batch hear that their result card is out.
    const ids = await query<{ user_id: string }>("SELECT user_id FROM enrollments WHERE batch_id = $1 AND status = 'allowed'", [batchId]);
    await notifyOnce(ids.map((r) => Number(r.user_id)), `result-${batchId}`, { title: 'Your result is out', body: 'Open your result card to see your marks.', url: `/learn/${batchId}/result` });
  }
  refresh(batchId);
  return { ok: true };
}

function emailHtml(r: BatchResult, row: ResultRow, link: string, base: string) {
  const cell = 'padding:9px 10px;border:1px solid #E5DEC9;';
  const lines = r.subjects
    .map((s) => {
      const m = row.marks[s.id];
      const fail = row.failed.includes(s.id);
      return `<tr><td style="${cell}" dir="auto">${esc(s.title)}</td><td style="${cell}text-align:center">${s.total}</td><td style="${cell}text-align:center">${s.passing}</td><td style="${cell}text-align:center;font-weight:bold;color:${fail ? '#C0392B' : '#2C221E'}">${m ?? 'Absent'}</td></tr>`;
    })
    .join('');
  const pass = row.passed;
  const stat = (label: string, value: string) =>
    `<td style="padding:10px 6px;text-align:center;border:1px solid #E5DEC9;background:#FCFBF8;"><div style="font-size:12px;color:#7A6A5D;">${label}</div><div style="font-size:17px;font-weight:700;color:#5A1818;">${value}</div></td>`;
  return emailPage(
    base,
    'Result announced',
    `${greeting(row.name)}
    <p style="margin:0 0 4px;">Your result for <strong dir="auto">${esc(r.course)}</strong> has been announced.</p>
    <p style="margin:0 0 16px;color:#7A6A5D;font-size:13px;" dir="auto">${esc(r.batch)}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:8px 0 16px;"><tr>
      ${stat('Percentage', `${row.percent}%`)}${stat('Grade', esc(row.grade))}${stat('Position', `${esc(ordinal(row.position))} of ${r.rows.length}`)}
    </tr></table>
    <div style="text-align:center;margin:0 0 16px;"><span style="display:inline-block;padding:6px 18px;border-radius:999px;font-weight:700;letter-spacing:1px;background:${pass ? '#F0FBF4' : '#FFF5F5'};color:${pass ? '#2D7D46' : '#C0392B'};border:1px solid ${pass ? '#2D7D46' : '#C0392B'};">${pass ? 'PASS' : 'FAIL'}</span></div>
    <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:14px;margin:12px 0;">
      <thead><tr style="background:#5A1818;color:#ffffff;"><th style="${cell}text-align:left">Subject</th><th style="${cell}">Total</th><th style="${cell}">Passing</th><th style="${cell}">Obtained</th></tr></thead>
      <tbody>${lines}
        <tr style="background:#FAF6F0;font-weight:bold"><td style="${cell}">Total</td><td style="${cell}text-align:center">${r.total}</td><td style="${cell}"></td><td style="${cell}text-align:center">${row.obtained}</td></tr>
      </tbody>
    </table>
    ${emailButton(link, 'See and print your result card')}
    ${emailSmall(`Passing marks are ${r.passPercent}% of each subject.`)}`
  );
}

function emailText(r: BatchResult, row: ResultRow, link: string) {
  const lines = r.subjects.map((s) => `${s.title}: ${row.marks[s.id] ?? 'Absent'} / ${s.total}`).join('\n');
  return `Assalam u alaikum ${row.name},\n\nYour result for ${r.course} (${r.batch}) has been announced.\n\n${lines}\nTotal: ${row.obtained} / ${r.total}\n${row.percent}% · Grade ${row.grade} · Position ${ordinal(row.position)} · ${row.passed ? 'PASS' : 'FAIL'}\n\nResult card: ${link}\n\nAl Midrar Institute`;
}

/** Emails every student (or the chosen ones) their marks. Only after the result is released. */
export async function emailResults(batchId: number, userIds?: number[]): Promise<ActionResult & { sent?: number; failed?: number }> {
  const admin = await resultStaff(batchId);
  if (!admin) return { ok: false, error: 'Only the office can do this for this batch.' };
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
      await sendMail(row.email, `Your result: ${r.course} (${r.batch})`, emailHtml(r, row, link, base), emailText(r, row, link));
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
