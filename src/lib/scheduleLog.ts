import 'server-only';
import { query, queryOne } from '@/lib/db';

/**
 * What was done with today's schedule, from the LMS page or from WhatsApp, so both places show the same day.
 * Kept in app_settings for today only (Pakistan date). Lines name subjects and times, never students or teachers.
 */
export type Run = { at: string; via: 'lms' | 'whatsapp'; by: string; lines: string[] };
type Log = { day: string; runs: Run[] };

export const pkToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());

export async function todayLog(): Promise<Run[]> {
  const v = (await queryOne<{ value: Log }>("SELECT value FROM app_settings WHERE key = 'schedule_log'"))?.value;
  return v && v.day === pkToday() && Array.isArray(v.runs) ? v.runs : [];
}

export async function recordRun(adminId: number, via: Run['via'], lines: string[]) {
  if (!lines.length) return;
  const by = (await queryOne<{ name: string }>('SELECT name FROM users WHERE id = $1', [adminId]))?.name ?? 'Admin';
  const runs = [...(await todayLog()), { at: new Date().toISOString(), via, by: by.slice(0, 80), lines: lines.slice(0, 40).map((l) => l.slice(0, 200)) }].slice(-20);
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('schedule_log', $1::text::jsonb, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [JSON.stringify({ day: pkToday(), runs }), adminId]
  );
}
