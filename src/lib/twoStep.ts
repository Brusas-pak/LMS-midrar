import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import QRCode from 'qrcode';
import { query, queryOne } from '@/lib/db';
import { startSession, type Role } from '@/lib/auth';
import { open, seal, secretsReady } from '@/lib/secretBox';
import { hit, reset, waitText } from '@/lib/rateLimit';
import { deviceId, logSecurity, requestInfo } from '@/lib/securityLog';
import { esc, mailConfigured, sendMail } from '@/lib/mail';

/**
 * Two-step sign-in for staff: after the password, a 6-digit code from an authenticator app (TOTP, RFC 6238)
 * or a one-time backup code. No session exists until the second step is passed: between the two steps the
 * browser holds only a short-lived "step" cookie, which opens nothing but the /login/two-step page.
 */
const STEP_COOKIE = 'lms_step';
const STEP_MIN = 15;
const TRUST_DAYS = 30;
export const GRACE_DAYS = 7;
const BACKUP_COUNT = 8;

const sha = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
/** Changes with the password, so a new password ends every open step and every trusted device. */
const pwTag = (passwordHash: string) => sha(`two-step:${passwordHash}`).slice(0, 32);
const cookieBase = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production' };

// ── The codes ────────────────────────────────────────────────────────────────

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf: Buffer) {
  let bits = 0, value = 0, out = '';
  for (const b of buf) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
    value &= (1 << bits) - 1;
  }
  return bits ? out + B32[(value << (5 - bits)) & 31] : out;
}
function unbase32(s: string) {
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const c of s) {
    value = (value << 5) | B32.indexOf(c);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
    value &= (1 << bits) - 1;
  }
  return Buffer.from(out);
}

export function totp(secret: string, step: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', unbase32(secret)).update(msg).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** The 30-second step this code belongs to (one step early or late is accepted), or null. */
function matchStep(secret: string, code: string) {
  const now = Math.floor(Date.now() / 30_000);
  let found: number | null = null;
  for (const s of [now - 1, now, now + 1]) if (crypto.timingSafeEqual(Buffer.from(totp(secret, s)), Buffer.from(code))) found = s;
  return found;
}

const newBackupCodes = () =>
  Array.from({ length: BACKUP_COUNT }, () => { const c = base32(crypto.randomBytes(7)).slice(0, 10); return `${c.slice(0, 5)}-${c.slice(5)}`; });
const cleanBackup = (s: string) => s.toUpperCase().replace(/[^A-Z2-7]/g, '');

// ── State ────────────────────────────────────────────────────────────────────

type Row = { secret: string | null; on_at: Date | string | null; codes_left: number; due_at: Date | string | null };
const load = (userId: number) =>
  queryOne<Row>('SELECT secret, on_at, jsonb_array_length(codes) AS codes_left, due_at FROM two_step WHERE user_id = $1', [userId]);

export async function twoStepState(userId: number) {
  const r = await load(userId);
  return { on: !!r?.on_at, since: r?.on_at ?? null, codesLeft: Number(r?.codes_left ?? 0), ready: secretsReady() };
}

type Who = { id: string; name: string; email: string; role: Role; password_hash: string; mail_hold: boolean };
const staffMember = (id: number) =>
  queryOne<Who>(
    `SELECT id, name, email, role, password_hash, mail_hold FROM users WHERE id = $1 AND active AND approval = 'approved' AND role IN ('admin', 'trainer')`,
    [id]
  );

/** Counts every try before it is checked, so many tries at once cannot slip past the limit. */
async function tryAllowed(userId: number): Promise<string | null> {
  const a = await hit('twoStep', userId);
  if (!a.ok) return waitText(a.retryAfter);
  const b = await hit('twoStepDay', userId);
  return b.ok ? null : waitText(b.retryAfter);
}
async function wrong(userId: number) {
  const { ip, info } = await requestInfo();
  await logSecurity('two_step_wrong', { userId, ip, deviceId: await deviceId(), info });
}
async function right(userId: number) {
  await reset('twoStep', userId);
  await reset('twoStepDay', userId);
}

/** Checks a code of someone who has two-step on. Each app code and each backup code works once. */
export async function checkCode(userId: number, input: string): Promise<{ ok: true; backup: boolean } | { ok: false; error: string }> {
  const stop = await tryAllowed(userId);
  if (stop) return { ok: false, error: stop };
  const digits = input.replace(/\s/g, '');
  const row = await load(userId);
  let backup = false, ok = false;
  if (row?.on_at && row.secret) {
    if (/^\d{6}$/.test(digits)) {
      const step = matchStep(open(row.secret), digits);
      ok = step !== null && (await query('UPDATE two_step SET last_step = $2 WHERE user_id = $1 AND last_step < $2 RETURNING user_id', [userId, step])).length === 1;
    } else if (cleanBackup(input).length === 10) {
      const h = sha(`backup:${cleanBackup(input)}`);
      ok = backup = (await query('UPDATE two_step SET codes = codes - $2::text WHERE user_id = $1 AND codes @> to_jsonb($2::text) RETURNING user_id', [userId, h])).length === 1;
    }
  }
  if (!ok) {
    await wrong(userId);
    return { ok: false, error: 'That code is not right. Use the newest code in the app.' };
  }
  await right(userId);
  if (backup) {
    const { ip, info } = await requestInfo();
    await logSecurity('backup_code_used', { userId, ip, deviceId: await deviceId(), info });
  }
  return { ok: true, backup };
}

// ── The step between password and session ────────────────────────────────────

export type Purpose = 'code' | 'setup' | 'change';
type Step = { user_id: string; purpose: Purpose; secret: string | null; client: string; pw_tag: string; done: boolean };

async function beginStep(user: { id: number; password_hash: string }, purpose: Purpose, client = '') {
  const token = crypto.randomBytes(32).toString('base64url');
  const secret = purpose === 'code' ? null : seal(base32(crypto.randomBytes(20)));
  await query('DELETE FROM login_steps WHERE expires_at < now()');
  await query(
    `INSERT INTO login_steps (token_hash, user_id, purpose, secret, client, pw_tag, expires_at) VALUES ($1, $2, $3, $4, $5, $6, now() + $7 * interval '1 minute')`,
    [sha(token), user.id, purpose, secret, client.slice(0, 2000), pwTag(user.password_hash), STEP_MIN]
  );
  (await cookies()).set(STEP_COOKIE, token, { ...cookieBase, path: '/login', maxAge: STEP_MIN * 60 });
}

async function currentStep() {
  const token = (await cookies()).get(STEP_COOKIE)?.value;
  if (!token) return null;
  const step = await queryOne<Step>('SELECT user_id, purpose, secret, client, pw_tag, done FROM login_steps WHERE token_hash = $1 AND expires_at > now()', [sha(token)]);
  if (!step) return null;
  const who = await staffMember(Number(step.user_id));
  if (!who || pwTag(who.password_hash) !== step.pw_tag) return null;
  return { hash: sha(token), step, who, id: Number(who.id) };
}
/** Uses the step up: only one request can ever finish it. */
const finish = async (hash: string) => (await query('UPDATE login_steps SET done = true, secret = NULL WHERE token_hash = $1 AND NOT done RETURNING token_hash', [hash])).length === 1;

const trustName = (id: number) => `lms_trust_${id}`;
async function trusted(user: { id: number; password_hash: string }) {
  const t = (await cookies()).get(trustName(user.id))?.value;
  return !!t && !!(await queryOne('SELECT 1 FROM trusted_devices WHERE token_hash = $1 AND user_id = $2 AND pw_tag = $3 AND expires_at > now()', [sha(t), user.id, pwTag(user.password_hash)]));
}
async function trustThis(who: Who) {
  const id = Number(who.id), token = crypto.randomBytes(32).toString('base64url');
  await query('DELETE FROM trusted_devices WHERE expires_at < now()');
  await query(`INSERT INTO trusted_devices (token_hash, user_id, pw_tag, expires_at) VALUES ($1, $2, $3, now() + $4 * interval '1 day')`, [sha(token), id, pwTag(who.password_hash), TRUST_DAYS]);
  (await cookies()).set(trustName(id), token, { ...cookieBase, path: '/login', maxAge: TRUST_DAYS * 86400 });
}
export const forgetDevices = (userId: number) => query('DELETE FROM trusted_devices WHERE user_id = $1', [userId]);

/**
 * The password was right. Returns true when a second step is needed (its cookie is set and nobody is signed in
 * yet: send them to /login/two-step), false when the caller may start the session now.
 */
export async function needsSecondStep(userId: number, client = ''): Promise<boolean> {
  const who = await staffMember(userId);
  if (!who) return false; // students
  const user = { id: userId, password_hash: who.password_hash };
  const row = await load(userId);
  if (row?.on_at) {
    if (await trusted(user)) return false;
    await beginStep(user, 'code', client);
    return true;
  }
  if (!secretsReady()) {
    console.error('two-step sign-in is not offered: DATA_KEY is not set');
    return false;
  }
  await query(
    `INSERT INTO two_step (user_id, due_at) VALUES ($1, now() + $2 * interval '1 day')
     ON CONFLICT (user_id) DO UPDATE SET due_at = COALESCE(two_step.due_at, EXCLUDED.due_at)`,
    [userId, GRACE_DAYS]
  );
  await beginStep(user, 'setup', client);
  return true;
}

/** From the profile, after the password (and the old code) was checked. */
export async function beginSetup(userId: number, change: boolean) {
  const who = await staffMember(userId);
  if (who) await beginStep({ id: userId, password_hash: who.password_hash }, change ? 'change' : 'setup');
}

export type StepView =
  | { kind: 'none' }
  | { kind: 'code' }
  | { kind: 'done' }
  | { kind: 'setup'; change: boolean; key: string; uri: string; qr: string; skipUntil: string | null };

/** What the /login/two-step page shows. */
export async function stepView(): Promise<StepView> {
  const s = await currentStep();
  if (!s) return { kind: 'none' };
  if (s.step.done) return { kind: 'done' };
  if (s.step.purpose === 'code') return { kind: 'code' };
  const key = open(s.step.secret!);
  const uri = `otpauth://totp/${encodeURIComponent(`Al Midrar LMS:${s.who.email}`)}?secret=${key}&issuer=${encodeURIComponent('Al Midrar LMS')}`;
  const row = await load(s.id);
  const due = row?.due_at ? new Date(row.due_at) : null;
  const skipUntil =
    s.step.purpose === 'setup' && due && due > new Date()
      ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'Asia/Karachi' }).format(due)
      : null;
  return { kind: 'setup', change: s.step.purpose === 'change', key, uri, qr: await QRCode.toDataURL(uri, { margin: 1, width: 360 }), skipUntil };
}

const EXPIRED = 'This page has expired. Please sign in again.';
export type StepResult = { ok: true; codes?: string[] } | { ok: false; error: string };

export async function finishCode(input: string, trust: boolean): Promise<StepResult> {
  const s = await currentStep();
  if (!s || s.step.done || s.step.purpose !== 'code') return { ok: false, error: EXPIRED };
  const c = await checkCode(s.id, input);
  if (!c.ok) return c;
  if (!(await finish(s.hash))) return { ok: false, error: EXPIRED };
  if (trust) await trustThis(s.who);
  await startSession(s.id, { client: s.step.client, email: s.who.email });
  return { ok: true };
}

export async function finishSetup(input: string, trust: boolean): Promise<StepResult> {
  const s = await currentStep();
  if (!s || s.step.done || s.step.purpose === 'code' || !s.step.secret) return { ok: false, error: EXPIRED };
  const stop = await tryAllowed(s.id);
  if (stop) return { ok: false, error: stop };
  const digits = input.replace(/\s/g, '');
  const at = /^\d{6}$/.test(digits) ? matchStep(open(s.step.secret), digits) : null;
  if (at === null) {
    await wrong(s.id);
    return { ok: false, error: 'That code is not right. Check that the phone sets its time automatically, then use the newest code.' };
  }
  if (!(await finish(s.hash))) return { ok: false, error: EXPIRED };
  const codes = newBackupCodes();
  // A plain setup never replaces a phone that is already linked; only "change phone" does.
  const saved = await query(
    `INSERT INTO two_step (user_id, secret, on_at, last_step, codes) VALUES ($1, $2, now(), $3, $4::text::jsonb)
     ON CONFLICT (user_id) DO UPDATE SET secret = EXCLUDED.secret, on_at = now(), last_step = EXCLUDED.last_step, codes = EXCLUDED.codes
      WHERE two_step.on_at IS NULL OR $5::boolean RETURNING user_id`,
    [s.id, s.step.secret, at, JSON.stringify(codes.map((c) => sha(`backup:${cleanBackup(c)}`))), s.step.purpose === 'change']
  );
  if (!saved.length) return { ok: false, error: 'Two-step sign-in is already on for this account. Please sign in again.' };
  await right(s.id);
  // Whoever was signed in with the password alone is signed out.
  await forgetDevices(s.id);
  await query('DELETE FROM sessions WHERE user_id = $1', [s.id]);
  if (trust) await trustThis(s.who);
  await startSession(s.id, { kind: 'two_step_on', client: s.step.client, email: s.who.email });
  await tell(s.who, s.step.purpose === 'change' ? 'The phone for two-step sign-in was changed' : 'Two-step sign-in was turned on');
  return { ok: true, codes };
}

/** "Not now", only while the first days after being asked last. */
export async function skipSetup(): Promise<StepResult> {
  const s = await currentStep();
  if (!s || s.step.done || s.step.purpose !== 'setup') return { ok: false, error: EXPIRED };
  const free = await queryOne('SELECT 1 FROM two_step WHERE user_id = $1 AND on_at IS NULL AND due_at > now()', [s.id]);
  if (!free) return { ok: false, error: 'Two-step sign-in is needed now. Please set it up to continue.' };
  if (!(await finish(s.hash))) return { ok: false, error: EXPIRED };
  await startSession(s.id, { client: s.step.client, email: s.who.email });
  return { ok: true };
}

export async function renewBackupCodes(userId: number) {
  const codes = newBackupCodes();
  await query('UPDATE two_step SET codes = $2::text::jsonb WHERE user_id = $1 AND on_at IS NOT NULL', [userId, JSON.stringify(codes.map((c) => sha(`backup:${cleanBackup(c)}`)))]);
  return codes;
}

/** Super admin, for a lost phone: everything is signed out and the next sign-in must set it up again, with no "Not now". */
export async function clearTwoStep(userId: number, by: number) {
  await query(`UPDATE two_step SET secret = NULL, on_at = NULL, last_step = 0, codes = '[]'::jsonb, due_at = now() WHERE user_id = $1`, [userId]);
  await forgetDevices(userId);
  await query('DELETE FROM login_steps WHERE user_id = $1', [userId]);
  await query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  const { ip, info } = await requestInfo();
  await logSecurity('two_step_reset', { userId, byUser: by, ip, deviceId: await deviceId(), info });
  const who = await staffMember(userId);
  if (who) await tell(who, 'Two-step sign-in was reset by the office');
}

/** A short email about a change, so a change the person did not make is noticed. Never stops the change. */
async function tell(who: Who, what: string) {
  if (!mailConfigured() || who.mail_hold) return;
  const end = 'If this was not you, change your password and tell the Al Midrar office now.';
  try {
    await sendMail(who.email, `${what}: Al Midrar LMS`,
      `<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:520px;margin:auto;padding:16px"><p dir="auto">Assalam u alaikum ${esc(who.name)},</p><p>${esc(what)} for your Al Midrar LMS account.</p><p>${end}</p></div>`,
      `Assalam u alaikum ${who.name},\n\n${what} for your Al Midrar LMS account.\n${end}`);
  } catch (e) {
    console.error('two-step email failed', e instanceof Error ? e.message : e);
  }
}
