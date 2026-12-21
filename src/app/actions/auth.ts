'use server';

import { normalizePhone, PHONE_ERROR } from '@/lib/phone';
import { redirect } from 'next/navigation';
import crypto from 'node:crypto';
import { audit, query, queryOne } from '@/lib/db';
import { esc, mailConfigured, sendMail } from '@/lib/mail';
import { siteUrl } from '@/lib/siteUrl';
import { blocked, clientIp, countOf, hit, hitBoth, reset, waitText } from '@/lib/rateLimit';
import { deviceId, logSecurity, requestInfo } from '@/lib/securityLog';
import {
  endSession,
  hasAnyAdmin,
  hashPassword,
  homeFor,
  passwordProblem,
  startSession,
  verifyPassword,
  type Role,
} from '@/lib/auth';

function safeEqual(a: string, b: string) {
  const x = crypto.createHash('sha256').update(a).digest();
  const y = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(x, y);
}

export type FormState = { error?: string } | undefined;

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!email || !password) return { error: 'Enter your email and password.' };

  // Brakes on wrong passwords, kept in the database. Per email (also per day), so a thousand IPs trying
  // one account still stop; per IP; and when the whole site sees a wave of wrong passwords, any IP or
  // email that already failed waits, while people who type their password right still get in.
  const ip = await clientIp();
  const client = String(form.get('client') || '');
  const tooMany = { error: 'Too many wrong attempts. Wait 10 minutes and try again.' };
  // A blocked try is logged once per 10 minutes per IP and email, so a flood cannot fill the log.
  const stopped = async () => {
    if ((await hit('secBlockedLog', `${ip ?? ''}|${email}`)).ok) {
      const r = await requestInfo(client);
      await logSecurity('login_blocked', { email, ip: r.ip, deviceId: await deviceId(), info: r.info });
    }
    return tooMany;
  };
  if ((await blocked('loginEmail', email)).ok === false || (await blocked('loginEmailDay', email)).ok === false) return stopped();
  if (ip && (await blocked('loginIp', ip)).ok === false) return stopped();
  if ((await blocked('loginAll', 'all')).ok === false) {
    if ((ip && (await countOf('loginIp', ip)) > 0) || (await countOf('loginEmail', email)) >= 2) return stopped();
  }

  const user = await queryOne<{ id: string; role: Role; password_hash: string; active: boolean; approval: string }>(
    'SELECT id, role, password_hash, active, approval FROM users WHERE email = $1',
    [email]
  );
  const ok = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !ok) {
    await hit('loginEmail', email);
    await hit('loginEmailDay', email);
    await hit('loginAll', 'all');
    if (ip) await hit('loginIp', ip);
    const r = await requestInfo(client);
    await logSecurity('login_failed', { userId: user ? Number(user.id) : null, email, ip: r.ip, deviceId: await deviceId(true), info: r.info });
    await new Promise((r) => setTimeout(r, 700)); // every wrong guess costs time
    return { error: 'Email or password is wrong.' };
  }
  if (!user.active) return { error: 'This account is disabled. Contact Al Midrar support.' };
  if (user.approval === 'pending') return { error: 'Your account is waiting for the office to approve it. We will let you know on WhatsApp or email.' };
  if (user.approval !== 'approved') return { error: 'This account was not approved. Please contact Al Midrar on WhatsApp.' };

  await reset('loginEmail', email);
  await startSession(Number(user.id), { client, email });
  redirect(homeFor(user.role));
}

export async function logout() {
  await endSession();
  redirect('/login');
}

/** Creates the very first admin. Refuses once any admin exists. */
export async function setupFirstAdmin(_prev: FormState, form: FormData): Promise<FormState> {
  if (await hasAnyAdmin()) return { error: 'An admin already exists. Please sign in.' };
  const ip = await clientIp();
  const v = await hit('setup', ip ?? 'all');
  if (!v.ok) return { error: waitText(v.retryAfter) };

  // On a site anyone can reach, only someone holding SETUP_CODE (set in the host's env) may create the first admin.
  const code = process.env.SETUP_CODE?.trim();
  if (process.env.VERCEL && !code) return { error: 'Set SETUP_CODE on the server first.' };
  if (code && !safeEqual(String(form.get('code') || '').trim(), code)) return { error: 'The setup code is wrong.' };

  const name = String(form.get('name') || '').trim();
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!name || !email) return { error: 'Name and email are required.' };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };

  const row = await queryOne<{ id: string }>(
    `INSERT INTO users (name, email, role, password_hash) VALUES ($1, $2, 'admin', $3) RETURNING id`,
    [name, email, await hashPassword(password)]
  );
  const id = Number(row!.id);
  // The first admin of a new site is its super admin (manages Zoom accounts), once only.
  if (!(await queryOne("SELECT 1 FROM app_settings WHERE key = 'super_admin_seeded'"))) {
    await query('UPDATE users SET super_admin = true WHERE id = $1', [id]);
    await query(`INSERT INTO app_settings (key, value) VALUES ('super_admin_seeded', '{}'::jsonb) ON CONFLICT (key) DO NOTHING`);
  }
  await audit(id, 'create', 'user', id, { role: 'admin', firstAdmin: true });
  await startSession(id);
  redirect('/admin/courses');
}

/**
 * A visitor creates their own student account. It opens no course by itself: the office enrols
 * the student in a batch after payment. Limited per IP; a hidden field catches simple bots.
 */
export async function signup(_prev: FormState, form: FormData): Promise<FormState> {
  if (String(form.get('website') || '')) return { error: 'Please try again.' }; // bots fill every field
  const v = await hitBoth('signup', 'signupAll', await clientIp());
  if (!v.ok) return { error: waitText(v.retryAfter) };

  const name = String(form.get('name') || '').trim().replace(/\s+/g, ' ').slice(0, 100);
  const email = String(form.get('email') || '').trim().toLowerCase().slice(0, 200);
  const phone = normalizePhone(String(form.get('phone') || ''));
  const password = String(form.get('password') || '');
  if (name.length < 2) return { error: 'Write your full name.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Email does not look right.' };
  if (phone === null) return { error: PHONE_ERROR };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (await queryOne('SELECT 1 FROM users WHERE email = $1', [email])) {
    return { error: 'An account with this email already exists. Please sign in.' };
  }
  const row = await queryOne<{ id: string }>(
    `INSERT INTO users (name, email, phone, role, password_hash, approval) VALUES ($1, $2, $3, 'student', $4, 'pending')
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [name, email, phone, await hashPassword(password)]
  );
  if (!row) return { error: 'An account with this email already exists. Please sign in.' };
  await audit(Number(row.id), 'signup', 'user', Number(row.id), { email });
  // No session: the account opens only after the office approves it.
  redirect('/signup/pending');
}

export type ResetState = { error?: string; sent?: boolean } | undefined;

const tokenHash = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

/**
 * Sends a password reset link. Always answers the same way, so nobody can learn which emails have accounts.
 * The link works once, for 30 minutes.
 */
export async function requestReset(_prev: ResetState, form: FormData): Promise<ResetState> {
  const email = String(form.get('email') || '').trim().toLowerCase().slice(0, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Email does not look right.' };
  if (!mailConfigured()) return { error: 'Email is not set up yet. Please contact Al Midrar on WhatsApp.' };
  const ip = await clientIp();
  if (!(await hitBoth('resetIp', 'resetAll', ip)).ok) return { error: 'Too many requests. Please wait and try again.' };
  if (!(await hit('resetEmail', email)).ok) return { sent: true }; // quietly: no flood of mails to one inbox

  const user = await queryOne<{ id: string; name: string; active: boolean }>(
    "SELECT id, name, active FROM users WHERE email = $1 AND approval = 'approved'",
    [email]
  );
  if (user?.active) {
    const token = crypto.randomBytes(32).toString('base64url');
    await query(`INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '30 minutes')`, [
      tokenHash(token),
      Number(user.id),
    ]);
    const link = `${await siteUrl()}/account/reset?t=${token}`;
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:520px;margin:auto;padding:16px">
  <h2 style="margin:0 0 12px;color:#b45309">Reset your password</h2>
  <p dir="auto">Assalam u alaikum ${esc(user.name)},</p>
  <p>Someone asked to reset the password of your Al Midrar LMS account. Press the button to choose a new one.</p>
  <p><a href="${esc(link)}" style="display:inline-block;background:#d97706;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
  <p style="color:#6b7280;font-size:13px">The link works once, for 30 minutes. If you did not ask for this, ignore this email; your password stays the same.</p>
  <p style="color:#6b7280;font-size:12px">Al Midrar Institute</p>
</div>`;
    const text = `Assalam u alaikum ${user.name},\n\nChoose a new password for your Al Midrar LMS account:\n${link}\n\nThe link works once, for 30 minutes. If you did not ask for this, ignore this email.\n\nAl Midrar Institute`;
    try {
      await sendMail(email, 'Reset your Al Midrar LMS password', html, text);
      await audit(Number(user.id), 'reset_requested', 'user', Number(user.id), {});
    } catch {
      return { error: 'The email could not be sent. Please try again in a few minutes.' };
    }
  }
  return { sent: true };
}

/** Sets the new password from a reset link, then signs out every device and signs this one in. */
export async function resetPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const token = String(form.get('t') || '');
  const password = String(form.get('password') || '');
  if (password !== String(form.get('confirm') || '')) return { error: 'The two passwords are not the same.' };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  // Marks the link used in the same step that checks it, so it can never work twice.
  const row = await queryOne<{ user_id: string }>(
    `UPDATE password_resets SET used_at = now()
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`,
    [tokenHash(token)]
  );
  if (!row) return { error: 'This link has expired or was already used. Ask for a new one.' };
  const id = Number(row.user_id);
  const user = await queryOne<{ role: Role; active: boolean }>('SELECT role, active FROM users WHERE id = $1', [id]);
  if (!user?.active) return { error: 'This account is disabled. Contact Al Midrar support.' };
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(password), id]);
  await query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [id]);
  await query('DELETE FROM sessions WHERE user_id = $1', [id]);
  await audit(id, 'password_reset', 'user', id, {});
  await startSession(id);
  redirect(homeFor(user.role));
}
