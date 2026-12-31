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
  appCrash: { limit: 5, windowSec: 3600 },
  // Sign-in: wrong passwords only.
  loginEmail: { limit: 5, windowSec: 600 }, // per email
  loginIp: { limit: 30, windowSec: 600 }, // per IP: stops trying many emails from one place
  loginEmailDay: { limit: 20, windowSec: 86400 }, // per email per day: many IPs, each trying a little, still stop here
  loginAll: { limit: 100, windowSec: 600 }, // wrong passwords on the whole site: above this the site is under attack
  twoStep: { limit: 5, windowSec: 600 }, // authenticator codes, per account (reset by a right one)
  twoStepDay: { limit: 30, windowSec: 86400 },
  setup: { limit: 10, windowSec: 600 }, // first-admin form, per IP
  signup: { limit: 5, windowSec: 3600 }, // new student accounts, per IP
  resetEmail: { limit: 3, windowSec: 3600 }, // reset emails, per address
  resetIp: { limit: 10, windowSec: 3600 }, // reset requests, per IP
  resetAll: { limit: 100, windowSec: 3600 }, // reset requests on the whole site
  ticketNew: { limit: 5, windowSec: 3600 }, // new support tickets, per user
  ticketReply: { limit: 30, windowSec: 600 }, // ticket replies, per user
  profile: { limit: 20, windowSec: 600 }, // profile and password changes, per user
  counselIp: { limit: 5, windowSec: 3600 }, // counseling requests, per IP
  verifyIp: { limit: 10, windowSec: 600 }, // official-number checks, per IP: too few to sweep through numbers
  verifyAll: { limit: 300, windowSec: 600 }, // when the IP is unknown: a ceiling for everyone together
  reportIp: { limit: 5, windowSec: 3600 }, // reports of fake numbers, per IP
  reportAll: { limit: 50, windowSec: 3600 }, // reports on the whole site
  counselAll: { limit: 60, windowSec: 3600 }, // when the IP is unknown: a ceiling for everyone together
  signupAll: { limit: 100, windowSec: 3600 }, // when the IP is unknown: a ceiling for everyone together
  // Exams (students). An exam page saves each pick, so this is generous.
  examAnswer: { limit: 240, windowSec: 60 },
  examStartSubmit: { limit: 20, windowSec: 60 },
  // Live classes. Pages poll every 15–30 s; these allow several tabs.
  liveJoin: { limit: 20, windowSec: 60 },
  liveStatus: { limit: 60, windowSec: 60 },
  liveAttend: { limit: 40, windowSec: 60 },
  classNote: { limit: 300, windowSec: 600 }, // a student's class notes: saved at most every 4 seconds
  videoProgress: { limit: 30, windowSec: 60 },
  accessRequest: { limit: 5, windowSec: 3600 }, // asking for more time on an ended course
  lorApply: { limit: 8, windowSec: 3600 }, // LoR requests, withdrawals and disputes, per student
  flashcard: { limit: 300, windowSec: 600 }, // flashcard answers, per student
  remindRead: { limit: 60, windowSec: 600 }, // "these reminders were seen", per student
  push: { limit: 20, windowSec: 3600 }, // turning phone notifications on/off, per person
  // Files: stops a script from pulling every file of a course.
  fileDownload: { limit: 600, windowSec: 600 }, // video seeking makes many range requests,
  // Admin work.
  revealPw: { limit: 5, windowSec: 900 }, // wrong passwords when opening a user's devices, per admin
  doorTry: { limit: 20, windowSec: 600 }, // hidden-door code checks, per super admin
  roomExport: { limit: 20, windowSec: 600 },
  billingExport: { limit: 30, windowSec: 600 },
  bulkUsers: { limit: 40, windowSec: 600 }, // bulk user import batches (100 rows each)
  secBlockedLog: { limit: 1, windowSec: 600 }, // log a blocked sign-in once per IP and email, not every try
  zoomVault: { limit: 5, windowSec: 900 }, // wrong Zoom-accounts passwords, per super admin
  reportExport: { limit: 30, windowSec: 600 }, // activity report downloads, per staff member
  upload: { limit: 120, windowSec: 600 },
  qrScan: { limit: 120, windowSec: 60 }, // attendance scans, per staff member (a busy class door)
  review: { limit: 10, windowSec: 3600 }, // student reviews and their videos, per user
  reviewVideo: { limit: 600, windowSec: 600 }, // playing review videos (range requests), per IP
  demoFile: { limit: 600, windowSec: 600 }, // playing public demo lessons (range requests), per IP
  lorOffice: { limit: 60, windowSec: 600 }, // letter designs, signers and finished letters, per admin
  lorDownload: { limit: 6, windowSec: 600 }, // a student's letter download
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

/**
 * Two brakes at once: per IP, and a ceiling for the whole site. An attacker with a thousand IPs
 * passes every per-IP limit, but not the site-wide one. The IP brake is checked first, so one noisy
 * visitor does not use up everybody's share.
 */
export async function hitBoth(ipRule: RuleName, allRule: RuleName, ip: string | null): Promise<Verdict> {
  if (ip) {
    const v = await hit(ipRule, ip);
    if (!v.ok) return v;
  }
  return hit(allRule, 'all');
}

/** How many times `name:id` was counted in its current window (0 when none). */
export async function countOf(name: RuleName, id: string | number): Promise<number> {
  const row = await queryOne<{ count: number }>(
    'SELECT count FROM rate_limits WHERE key = $1 AND window_start > now() - make_interval(secs => $2)',
    [`${name}:${id}`, RULES[name].windowSec]
  );
  return row ? Number(row.count) : 0;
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
 * The visitor's IP, only from a header that cannot be forged:
 * - on Vercel, which overwrites x-real-ip itself;
 * - on the company server, when our own nginx sets it (TRUST_PROXY=1).
 * Anywhere else the header could be faked, so IP limits are skipped (the per-email, per-user and
 * site-wide limits still apply).
 */
export async function clientIp(): Promise<string | null> {
  const onVercel = process.env.VERCEL === '1';
  if (!onVercel && process.env.TRUST_PROXY !== '1') return null;
  const h = await headers();
  const ip = onVercel ? h.get('x-real-ip') || h.get('x-vercel-forwarded-for')?.split(',')[0] : h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0];
  const clean = ip?.trim().slice(0, 64);
  return clean || null;
}

export const waitText = (sec: number) =>
  sec >= 90 ? `Too many requests. Please wait ${Math.ceil(sec / 60)} minutes and try again.` : `Too many requests. Please wait ${sec} seconds and try again.`;

/** Ready-made 429 reply for API routes. */
export const tooMany = (sec: number) =>
  Response.json({ ok: false, error: waitText(sec) }, { status: 429, headers: { 'Retry-After': String(sec) } });
