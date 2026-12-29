import 'server-only';
import crypto from 'node:crypto';
import { audit, query, queryOne } from '@/lib/db';
import { esc, sendMail } from '@/lib/mail';
import { siteUrl } from '@/lib/siteUrl';
import { tellStudents } from '@/lib/studentUpdates';

const tokenHash = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

/** Emails a one-time link to choose a new password, working for `minutes`. Throws when the mail fails. */
export async function sendResetLink(userId: number, name: string, email: string, minutes: number) {
  if (await queryOne('SELECT 1 FROM users WHERE id = $1 AND mail_hold', [userId])) throw new Error('This account has a made-up email');
  const token = crypto.randomBytes(32).toString('base64url');
  await query(`INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, now() + $3 * interval '1 minute')`, [tokenHash(token), userId, minutes]);
  const link = `${await siteUrl()}/account/reset?t=${token}`;
  const span = minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:520px;margin:auto;padding:16px">
  <h2 style="margin:0 0 12px;color:#b45309">Choose a new password</h2>
  <p dir="auto">Assalam u alaikum ${esc(name)},</p>
  <p>A new password was asked for your Al Midrar LMS account. Press the button to choose it.</p>
  <p><a href="${esc(link)}" style="display:inline-block;background:#d97706;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
  <p style="color:#6b7280;font-size:13px">The link works once, for ${span}. If you did not ask for this, ignore this email; your password stays the same.</p>
  <p style="color:#6b7280;font-size:12px">Al Midrar Institute</p>
</div>`;
  const text = `Assalam u alaikum ${name},\n\nChoose a new password for your Al Midrar LMS account:\n${link}\n\nThe link works once, for ${span}. If you did not ask for this, ignore this email.\n\nAl Midrar Institute`;
  await sendMail(email, 'Choose a new Al Midrar LMS password', html, text);
  await audit(userId, 'reset_requested', 'user', userId, {});
}

/** A student asks for a new password; one open request at a time (a second ask changes nothing). */
export async function askPasswordChange(userId: number, source: 'profile' | 'forgot') {
  const r = await queryOne(
    `INSERT INTO password_requests (user_id, source) VALUES ($1, $2) ON CONFLICT (user_id) WHERE status = 'pending' DO NOTHING RETURNING id`,
    [userId, source]
  );
  if (r) await audit(userId, 'password_request', 'user', userId, { source });
}

export async function openRequestOf(userId: number) {
  return queryOne<{ created_at: Date }>("SELECT created_at FROM password_requests WHERE user_id = $1 AND status = 'pending'", [userId]);
}

export type PasswordRequest = { id: number; user_id: number; name: string; email: string; source: string; created_at: Date };

export async function pendingRequests(): Promise<PasswordRequest[]> {
  const rows = await query<{ id: string; user_id: string; name: string; email: string; source: string; created_at: Date }>(
    `SELECT r.id, r.user_id, u.name, u.email, r.source, r.created_at FROM password_requests r JOIN users u ON u.id = r.user_id AND u.deleted_at IS NULL
      WHERE r.status = 'pending' ORDER BY r.created_at LIMIT 100`
  );
  return rows.map((r) => ({ ...r, id: Number(r.id), user_id: Number(r.user_id) }));
}

/** Approve: the student gets the reset link by email (24 hours). Reject: nothing is sent. */
export async function decideRequest(adminId: number, id: number, approve: boolean): Promise<{ ok: boolean; error?: string }> {
  const r = await queryOne<{ user_id: string; name: string; email: string; active: boolean }>(
    `UPDATE password_requests p SET status = $3, decided_by = $2, decided_at = now()
       FROM users u WHERE p.id = $1 AND p.status = 'pending' AND u.id = p.user_id
     RETURNING p.user_id, u.name, u.email, u.active`,
    [id, adminId, approve ? 'approved' : 'rejected']
  );
  if (!r) return { ok: false, error: 'This request was already handled.' };
  await audit(adminId, approve ? 'approve' : 'reject', 'password_request', id, { user: Number(r.user_id) });
  if (!approve) {
    await tellStudents([Number(r.user_id)], { about: 'password', cat: 'help', title: 'About your new password request', body: 'It was not approved. Ask the office in the Help center.', url: '/dashboard/support' });
    return { ok: true };
  }
  if (!r.active) return { ok: false, error: 'This account is disabled, so no link was sent.' };
  try {
    await sendResetLink(Number(r.user_id), r.name, r.email, 24 * 60);
    await tellStudents([Number(r.user_id)], { about: 'password', cat: 'help', title: 'Your new password link is sent', body: 'Check your email. The link works for 24 hours.', url: '/dashboard/profile' });
  } catch {
    return { ok: false, error: 'Approved, but the email could not be sent. Check the email settings.' };
  }
  return { ok: true };
}
