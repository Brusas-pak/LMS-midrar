import 'server-only';
import { query, queryOne } from '@/lib/db';
import { periodRange, type Period } from '@/lib/activityStats';
import type { DeviceInfo } from '@/lib/deviceInfo';

export const KINDS: Record<string, string> = {
  login: 'Signed in',
  login_new_device: 'Signed in, new device',
  login_failed: 'Wrong password',
  login_blocked: 'Blocked (too many tries)',
  logout: 'Signed out',
  signed_out_by_admin: 'Signed out by admin',
  password_changed: 'Password changed',
  ip_change: 'Network changed in a session',
  vault_wrong: 'Wrong second password',
  room_open: 'Security room opened',
  room_export: 'Security log exported',
  devices_viewed: 'Devices viewed by admin',
  reveal_wrong: 'Wrong password to view devices',
  two_step_on: 'Two-step sign-in set up',
  two_step_wrong: 'Wrong two-step code',
  two_step_reset: 'Two-step reset by super admin',
  backup_code_used: 'Signed in with a backup code',
};

export type RoomFilter = { period: Period; from: string; to: string; kind: string; q: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function readFilter(sp: Record<string, string | string[] | undefined>, today: string): RoomFilter & { range: { from: string; to: string } | null } {
  const one = (k: string) => String(Array.isArray(sp[k]) ? sp[k]![0] : sp[k] ?? '').slice(0, 80);
  const p = one('period');
  const period: Period = p === 'month' || p === 'all' || p === 'custom' ? p : 'week';
  const from = DAY.test(one('from')) ? one('from') : '';
  const to = DAY.test(one('to')) ? one('to') : '';
  const kind = Object.hasOwn(KINDS, one('kind')) ? one('kind') : '';
  const range = period === 'all' ? null : periodRange(period, today, from || today, to || today);
  return { period, from, to, kind, q: one('q').trim(), range };
}

/** WHERE clause and values for a filter. Values are always parameters. */
function where(f: ReturnType<typeof readFilter>) {
  const w: string[] = [];
  const v: unknown[] = [];
  if (f.range) {
    v.push(`${f.range.from}T00:00:00+05:00`);
    w.push(`l.at >= $${v.length}::timestamptz`);
    v.push(`${f.range.to}T00:00:00+05:00`);
    w.push(`l.at < $${v.length}::timestamptz + interval '1 day'`);
  }
  if (f.kind) {
    v.push(f.kind);
    w.push(`l.kind = $${v.length}`);
  }
  if (f.q) {
    v.push(`%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    w.push(`(l.email ILIKE $${v.length} OR u.name ILIKE $${v.length} OR u.email ILIKE $${v.length} OR l.ip ILIKE $${v.length} OR l.device_id ILIKE $${v.length})`);
  }
  return { sql: w.length ? `WHERE ${w.join(' AND ')}` : '', v };
}

export type LogRow = {
  id: string;
  at: Date;
  kind: string;
  user_id: string | null;
  name: string | null;
  role: string | null;
  email: string;
  by_name: string | null;
  ip: string;
  device_id: string;
  info: Partial<DeviceInfo> & Record<string, unknown>;
};

export async function logRows(f: ReturnType<typeof readFilter>, limit: number): Promise<LogRow[]> {
  const { sql, v } = where(f);
  return query<LogRow>(
    `SELECT l.id, l.at, l.kind, l.user_id, u.name, u.role, COALESCE(NULLIF(l.email, ''), u.email, '') AS email, b.name AS by_name, l.ip, l.device_id, l.info
       FROM security_log l LEFT JOIN users u ON u.id = l.user_id LEFT JOIN users b ON b.id = l.by_user
       ${sql} ORDER BY l.id DESC LIMIT ${Math.min(Math.max(1, limit), 50000)}`,
    v
  );
}

export async function summary(f: ReturnType<typeof readFilter>) {
  const { sql, v } = where({ ...f, kind: '' });
  const rows = await query<{ kind: string; n: string }>(
    `SELECT l.kind, count(*)::text AS n FROM security_log l LEFT JOIN users u ON u.id = l.user_id ${sql} GROUP BY l.kind`,
    v
  );
  const by = Object.fromEntries(rows.map((r) => [r.kind, Number(r.n)]));
  const w = sql ? `${sql} AND` : 'WHERE';
  const [ips, emails, countries] = await Promise.all([
    query<{ ip: string; n: string; emails: string; last: Date }>(
      `SELECT l.ip, count(*)::text AS n, count(DISTINCT l.email)::text AS emails, max(l.at) AS last
         FROM security_log l LEFT JOIN users u ON u.id = l.user_id ${w} l.kind IN ('login_failed', 'login_blocked') AND l.ip <> ''
        GROUP BY l.ip ORDER BY count(*) DESC LIMIT 8`,
      v
    ),
    query<{ email: string; n: string; ips: string; last: Date }>(
      `SELECT l.email, count(*)::text AS n, count(DISTINCT NULLIF(l.ip, ''))::text AS ips, max(l.at) AS last
         FROM security_log l LEFT JOIN users u ON u.id = l.user_id ${w} l.kind IN ('login_failed', 'login_blocked')
        GROUP BY l.email ORDER BY count(*) DESC LIMIT 8`,
      v
    ),
    query<{ name: string; user_id: string; places: string }>(
      `SELECT u.name, l.user_id, string_agg(DISTINCT l.info->>'country', ', ') AS places
         FROM security_log l JOIN users u ON u.id = l.user_id ${w} l.kind IN ('login', 'login_new_device') AND l.info ? 'country'
        GROUP BY u.name, l.user_id HAVING count(DISTINCT l.info->>'country') > 1 LIMIT 20`,
      v
    ),
  ]);
  return { by, ips, emails, countries };
}

/** Recomputes every row's hash. Any edit made outside the app (even by a database owner) shows here. */
/**
 * Checks the log was not edited or cut: every row's hash must match its contents, every link must point to a
 * row that exists, and walking back from the newest row must reach every row written since the tail table
 * was made. Rows from before that (old_max) were linked by id and may branch, so only the first two apply.
 */
export async function chainCheck(): Promise<{ rows: number; brokenAt: number | null }> {
  const r = await queryOne<{ rows: string; bad: string | null }>(
    `WITH RECURSIVE tail AS (SELECT hash, old_max FROM security_log_tail),
     walk AS (
       SELECT s.id, s.prev_hash FROM security_log s JOIN tail ON s.hash = tail.hash
       UNION
       SELECT s.id, s.prev_hash FROM security_log s JOIN walk w ON s.hash = w.prev_hash AND w.prev_hash <> ''
     ),
     bad AS (
       SELECT s.id FROM security_log s
        WHERE s.hash <> encode(sha256(convert_to(s.prev_hash || '|' || (to_jsonb(s) - 'hash' - 'prev_hash')::text, 'UTF8')), 'hex')
           OR (s.prev_hash <> '' AND NOT EXISTS (SELECT 1 FROM security_log p WHERE p.hash = s.prev_hash))
       UNION ALL
       SELECT s.id FROM security_log s, tail
        WHERE s.id > tail.old_max AND NOT EXISTS (SELECT 1 FROM walk w WHERE w.id = s.id)
     )
     SELECT (SELECT count(*) FROM security_log)::text AS rows, (SELECT min(id) FROM bad)::text AS bad`
  );
  return { rows: Number(r?.rows ?? 0), brokenAt: r?.bad ? Number(r.bad) : null };
}

export type LiveSession = { id: string; user_id: string; name: string; role: string; device_id: string; info: Partial<DeviceInfo>; created_at: Date; last_seen: Date | null; last_ip: string };

/** Signed-in devices now; with a search, only the matching person (name or email), IP or device id. */
export async function liveSessions(limit = 300, q = ''): Promise<LiveSession[]> {
  const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return query<LiveSession>(
    `SELECT s.id, s.user_id, u.name, u.role, s.device_id, s.info, s.created_at, s.last_seen, s.last_ip
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.expires_at > now()
        AND ($1::text IS NULL OR u.name ILIKE $1 OR u.email ILIKE $1 OR s.last_ip ILIKE $1 OR s.device_id ILIKE $1)
      ORDER BY COALESCE(s.last_seen, s.created_at) DESC LIMIT ${limit}`,
    [like]
  );
}
