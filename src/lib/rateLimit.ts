import 'server-only';
import { headers } from 'next/headers';
import { query, queryOne } from '@/lib/db';

/**
 * Rate limits per user (and per email / IP for sign-in), counted in the database so they hold
 * across restarts and across several server processes. Fixed windows: simple and good enough here.
 *
 * Limits are per person, never one shared limit for everybody: one misbehaving account or script
 * must not lock out the rest of the students.
 */
export type Rule = { limit: number; windowSec: number };

export const RULES = {
  // Sign-in: wrong passwords only.
  loginEmail: { limit: 5, windowSec: 600 }, // per email
  loginIp: { limit: 30, windowSec: 600 }, // per IP: stops trying many emails from one place
  setup: { limit: 10, windowSec: 600 }, // first-admin form, per IP
  signup: { limit: 5, windowSec: 3600 }, // new student accounts, per IP
  resetEmail: { limit: 3, windowSec: 3600 }, // reset emails, per address
  resetIp: { limit: 10, windowSec: 3600 }, // reset requests, per IP
  ticketNew: { limit: 5, windowSec: 3600 }, // new support tickets, per user
  ticketReply: { limit: 30, windowSec: 600 }, // ticket replies, per user
  profile: { limit: 20, windowSec: 600 }, // profile and password changes, per user
  counselIp: { limit: 5, windowSec: 3600 }, // counseling requests, per IP
  verifyIp: { limit: 10, windowSec: 600 }, // official-number checks, per IP: too few to sweep through numbers
  verifyAll: { limit: 300, windowSec: 600 }, // when the IP is unknown: a ceiling for everyone together
  reportIp: { limit: 5, windowSec: 3600 }, // reports of fake numbers, per IP
  counselAll: { limit: 60, windowSec: 3600 }, // when the IP is unknown: a ceiling for everyone together
  signupAll: { limit: 100, windowSec: 3600 }, // when the IP is unknown: a ceiling for everyone together
  // Exams (students). An exam page saves each pick, so this is generous.
  examAnswer: { limit: 240, windowSec: 60 },
  examStartSubmit: { limit: 20, windowSec: 60 },
  // Live classes. Pages poll every 15–30 s; these allow several tabs.
  liveJoin: { limit: 20, windowSec: 60 },
  liveStatus: { limit: 30, windowSec: 60 },
  liveAttend: { limit: 20, windowSec: 60 },
  videoProgress: { limit: 30, windowSec: 60 },
  // Files: stops a script from pulling every file of a course.
  fileDownload: { limit: 600, windowSec: 600 }, // video seeking makes many range requests,
  // Admin work.
  upload: { limit: 120, windowSec: 600 },
  review: { limit: 10, windowSec: 3600 }, // student reviews and their videos, per user
  reviewVideo: { limit: 600, windowSec: 600 }, // playing review videos (range requests), per IP
  importCsv: { limit: 20, windowSec: 600 },
  resultEmail: { limit: 5, windowSec: 3600 },
  translate: { limit: 60, windowSec: 600 },
  translateBulk: { limit: 5, windowSec: 600 },
} satisfies Record<string, Rule>;

export type RuleName = keyof typeof RULES;
export type Verdict = { ok: true } | { ok: false; retryAfter: number };

let lastSweep = 0;

/** Counts one request against `name:id`. Returns ok:false (with seconds to wait) once over the limit. */
export async function hit(name: RuleName, id: string | number): Promise<Verdict> {
  const { limit, windowSec } = RULES[name];
  const row = await queryOne<{ count: number; left: number }>(
    `INSERT INTO rate_limits AS r (key, window_start, count) VALUES ($1, now(), 1)
     ON CONFLICT (key) DO UPDATE SET
       count        = CASE WHEN r.window_start <= now() - make_interval(secs => $2) THEN 1 ELSE r.count + 1 END,
       window_start = CASE WHEN r.window_start <= now() - make_interval(secs => $2) THEN now() ELSE r.window_start END
     RETURNING count, CEIL(EXTRACT(EPOCH FROM (r.window_start + make_interval(secs => $2) - now())))::int AS left`,
    [`${name}:${id}`, windowSec]
  );
  sweep();
  if (row && Number(row.count) > limit) return { ok: false, retryAfter: Math.max(1, Number(row.left)) };
  return { ok: true };
}

/** Looks without counting: is `name:id` already over its limit? (For sign-in, where only failures count.) */
export async function blocked(name: RuleName, id: string | number): Promise<Verdict> {
  const { limit, windowSec } = RULES[name];
  const row = await queryOne<{ count: number; left: number }>(
    `SELECT count, CEIL(EXTRACT(EPOCH FROM (window_start + make_interval(secs => $2) - now())))::int AS left
       FROM rate_limits WHERE key = $1 AND window_start > now() - make_interval(secs => $2)`,
    [`${name}:${id}`, windowSec]
  );
  if (row && Number(row.count) >= limit) return { ok: false, retryAfter: Math.max(1, Number(row.left)) };
  return { ok: true };
}

/** Clears a counter, e.g. after a correct password. */
export async function reset(name: RuleName, id: string | number) {
  await query('DELETE FROM rate_limits WHERE key = $1', [`${name}:${id}`]);
}

/** Drops finished windows now and then, so the table stays small. These are counters, not records. */
function sweep() {
  if (Date.now() - lastSweep < 10 * 60_000) return;
  lastSweep = Date.now();
  query("DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'").catch(() => {});
}

/**
 * The visitor's IP, but only when a proxy we run (nginx on the company server) sets it.
 * Set TRUST_PROXY=1 there. Without it the header could be forged, so IP limits are skipped
 * (the per-email and per-user limits still apply).
 */
export async function clientIp(): Promise<string | null> {
  if (process.env.TRUST_PROXY !== '1') return null;
  const h = await headers();
  const ip = h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0];
  const clean = ip?.trim().slice(0, 64);
  return clean || null;
}

export const waitText = (sec: number) =>
  sec >= 90 ? `Too many requests. Please wait ${Math.ceil(sec / 60)} minutes and try again.` : `Too many requests. Please wait ${sec} seconds and try again.`;

/** Ready-made 429 reply for API routes. */
export const tooMany = (sec: number) =>
  Response.json({ ok: false, error: waitText(sec) }, { status: 429, headers: { 'Retry-After': String(sec) } });
