'use server';

import { revalidatePath } from 'next/cache';
import { audit, queryOne } from '@/lib/db';
import { hashPassword, requireUser } from '@/lib/auth';
import { hit, waitText } from '@/lib/rateLimit';
import { parseBulk } from '@/lib/bulkUsers';
import { batchName, tellStudents } from '@/lib/studentUpdates';

export type BulkResult = { line: number; email: string; status: 'created' | 'enrolled' | 'skipped' | 'error'; note: string };

/**
 * Adds up to 100 people per call (the page sends a big sheet in parts, so 1000+ rows never time out).
 * Every row is checked again here: the browser's own check is only for the preview.
 * Accounts without a password get none that works: the person sets one with "Forgot password".
 */
export async function importBulk(table: string[][]): Promise<{ ok: true; results: BulkResult[] } | { ok: false; error: string }> {
  const admin = await requireUser('admin');
  if (!Array.isArray(table) || table.length < 2 || table.length > 101 || !table.every((r) => Array.isArray(r) && r.length <= 20 && r.every((c) => typeof c === 'string' && c.length <= 300)))
    return { ok: false, error: 'Send at most 100 rows at a time.' };
  const v = await hit('bulkUsers', admin.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const { rows, issues, error } = parseBulk(table);
  if (error) return { ok: false, error };
  const results: BulkResult[] = issues.map((i) => ({ line: i.line, email: '', status: 'error', note: i.problem }));
  const batchOk = new Map<number, boolean>();
  const batchExists = async (id: number) => {
    if (!batchOk.has(id)) batchOk.set(id, !!(await queryOne('SELECT 1 FROM batches WHERE id = $1 AND NOT archived', [id])));
    return batchOk.get(id)!;
  };
  const joined = new Map<number, number[]>();
  const enrol = async (userId: number, batch: number) => {
    const done = !!(await queryOne(
      `INSERT INTO enrollments (user_id, batch_id, enrolled_by) VALUES ($1, $2, $3) ON CONFLICT (user_id, batch_id) DO NOTHING RETURNING id`,
      [userId, batch, admin.id]
    ));
    if (done) joined.set(batch, [...(joined.get(batch) ?? []), userId]);
    return done;
  };

  for (const r of rows) {
    try {
      if (r.batch !== null && !(await batchExists(r.batch))) {
        results.push({ line: r.line, email: r.email, status: 'error', note: `Batch B-${r.batch} not found.` });
        continue;
      }
      const have = await queryOne<{ id: string; role: string; deleted: boolean }>('SELECT id, role, deleted_at IS NOT NULL AS deleted FROM users WHERE email = $1', [r.email]);
      if (have) {
        if (have.deleted) {
          results.push({ line: r.line, email: r.email, status: 'skipped', note: 'A deleted account has this email. Restore it first.' });
        } else if (r.batch === null) {
          results.push({ line: r.line, email: r.email, status: 'skipped', note: 'Already has an account.' });
        } else if (have.role !== 'student') {
          results.push({ line: r.line, email: r.email, status: 'skipped', note: `Already an account (${have.role}); not enrolled.` });
        } else {
          const added = await enrol(Number(have.id), r.batch);
          if (added) await audit(admin.id, 'enroll', 'user', Number(have.id), { batch: r.batch, bulk: true });
          results.push({ line: r.line, email: r.email, status: added ? 'enrolled' : 'skipped', note: added ? `Existing account added to B-${r.batch}.` : `Already in B-${r.batch}.` });
        }
        continue;
      }
      const hash = r.password ? await hashPassword(r.password) : 'none';
      const row = await queryOne<{ id: string }>(
        `INSERT INTO users (name, email, phone, city, country, role, password_hash) VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (email) DO NOTHING RETURNING id`,
        [r.name, r.email, r.phone, r.city, r.country, r.role, hash]
      );
      if (!row) {
        results.push({ line: r.line, email: r.email, status: 'skipped', note: 'Already has an account.' });
        continue;
      }
      const id = Number(row.id);
      await audit(admin.id, 'create', 'user', id, { email: r.email, role: r.role, bulk: true });
      let note = r.password ? 'Created with the given password.' : 'Created; sets own password with "Forgot password".';
      if (r.batch !== null && r.role === 'student') {
        await enrol(id, r.batch);
        note += ` Enrolled in B-${r.batch}.`;
      }
      results.push({ line: r.line, email: r.email, status: 'created', note });
    } catch {
      results.push({ line: r.line, email: r.email, status: 'error', note: 'Could not be saved. Try this row again.' });
    }
  }
  for (const [batch, ids] of joined) await tellStudents(ids, { about: `course-${batch}`, cat: 'access', title: 'You are added to a course', body: await batchName(batch), url: '/dashboard?view=courses' });
  revalidatePath('/admin/users');
  return { ok: true, results: results.sort((a, b) => a.line - b.line) };
}
