'use server';

import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { hit } from '@/lib/rateLimit';

/** The student has seen these reminders. Always their own (the id comes from the session); a mark says nothing but "seen". */
export async function markRemindersRead(marks: string[]): Promise<void> {
  const user = await requireUser('student');
  if (!Array.isArray(marks)) return;
  const clean = [...new Set(marks.filter((m) => typeof m === 'string' && /^[0-9a-f]{16}$/.test(m)))].slice(0, 80);
  if (!clean.length || !(await hit('remindRead', user.id)).ok) return;
  await query(
    `INSERT INTO reminders_read (user_id, mark) SELECT $1, m FROM unnest($2::text[]) AS m
      WHERE (SELECT count(*) FROM reminders_read WHERE user_id = $1) < 20000 ON CONFLICT DO NOTHING`,
    [user.id, clean]
  );
}
