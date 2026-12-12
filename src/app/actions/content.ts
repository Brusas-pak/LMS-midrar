'use server';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import type { ActionResult } from './courses';

async function batchOfActivity(id: number) {
  const r = await queryOne<{ batch_id: string }>(
    `SELECT s.batch_id FROM activities a JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
      WHERE a.id = $1`,
    [id]
  );
  return r ? Number(r.batch_id) : null;
}

function refresh(batchId: number | null) {
  if (batchId) {
    revalidatePath(`/admin/batches/${batchId}`);
    revalidatePath(`/learn/${batchId}`);
  }
}

const cleanTitle = (t: string) => {
  const v = String(t || '').trim().replace(/\s+/g, ' ');
  return v && v.length <= 150 ? v : null;
};

// ── Items inside sections ────────────────────────────────────────────────────

export async function addLink(sectionId: number, title: string, url: string): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const t = cleanTitle(title);
  if (!t) return { ok: false, error: 'Write a title (up to 150 characters).' };
  let u: URL;
  try {
    u = new URL(String(url || '').trim());
  } catch {
    return { ok: false, error: 'Paste a full link starting with https://' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, error: 'Only web links (https://) are allowed.' };

  const section = await queryOne<{ batch_id: string }>(
    'SELECT s.batch_id FROM sections x JOIN subjects s ON s.id = x.subject_id WHERE x.id = $1 AND NOT x.archived',
    [sectionId]
  );
  if (!section) return { ok: false, error: 'Section not found.' };
  const row = await queryOne<{ id: string }>(
    `INSERT INTO activities (section_id, kind, title, url, created_by, sort)
     VALUES ($1, 'link', $2, $3, $4, COALESCE((SELECT MAX(sort) + 1 FROM activities WHERE section_id = $1), 0))
     RETURNING id`,
    [sectionId, t, u.toString(), admin.id]
  );
  const id = Number(row!.id);
  await audit(admin.id, 'create', 'activity', id, { kind: 'link', title: t, url: u.toString() });
  refresh(Number(section.batch_id));
  return { ok: true, id };
}

export async function renameActivity(id: number, title: string): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const t = cleanTitle(title);
  if (!t) return { ok: false, error: 'Write a title (up to 150 characters).' };
  const before = await queryOne<{ title: string }>('SELECT title FROM activities WHERE id = $1', [id]);
  if (!before) return { ok: false, error: 'Not found.' };
  await query('UPDATE activities SET title = $2 WHERE id = $1', [id, t]);
  await audit(admin.id, 'rename', 'activity', id, { from: before.title, to: t });
  refresh(await batchOfActivity(id));
  return { ok: true };
}

/** Hides the item for good (kept in the database and the file stays in storage). */
export async function archiveActivity(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const row = await queryOne<{ title: string }>('UPDATE activities SET archived = true WHERE id = $1 RETURNING title', [id]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'archive', 'activity', id, { title: row.title });
  refresh(await batchOfActivity(id));
  return { ok: true };
}

/** Show/hide for students, or allow/stop downloads. */
export async function setActivityFlag(id: number, flag: 'visible' | 'allow_download', value: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const column = flag === 'visible' ? 'visible' : 'allow_download'; // fixed list, never from input
  const row = await queryOne(`UPDATE activities SET ${column} = $2 WHERE id = $1 AND NOT archived RETURNING id`, [id, !!value]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'update', 'activity', id, { [column]: !!value });
  refresh(await batchOfActivity(id));
  return { ok: true };
}

/** Moves an item one place up or down inside its section. */
export async function moveActivity(id: number, direction: 'up' | 'down'): Promise<ActionResult> {
  await requireUser('admin');
  const items = await query<{ id: string }>(
    `SELECT id FROM activities WHERE section_id = (SELECT section_id FROM activities WHERE id = $1) AND NOT archived
      ORDER BY sort, id`,
    [id]
  );
  const ids = items.map((r) => Number(r.id));
  const i = ids.indexOf(id);
  const j = direction === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  for (let k = 0; k < ids.length; k++) await query('UPDATE activities SET sort = $2 WHERE id = $1', [ids[k], k]);
  refresh(await batchOfActivity(id));
  return { ok: true };
}

// ── Students in a batch ─────────────────────────────────────────────────────

export async function enrollStudent(
  _prev: { error?: string; done?: string } | undefined,
  form: FormData
): Promise<{ error?: string; done?: string }> {
  const admin = await requireUser('admin');
  const batchId = Number(form.get('batch_id'));
  const email = String(form.get('email') || '').trim().toLowerCase();
  const expires = String(form.get('expires_at') || '') || null;
  if (!email) return { error: 'Write the student’s email.' };
  if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) return { error: 'Pick a valid expiry date.' };

  const student = await queryOne<{ id: string; name: string; role: string }>(
    'SELECT id, name, role FROM users WHERE lower(email) = $1',
    [email]
  );
  if (!student) return { error: 'No user with this email. Add them in Users first.' };
  if (student.role !== 'student') return { error: 'This account is not a student.' };
  const batch = await queryOne('SELECT 1 FROM batches WHERE id = $1 AND NOT archived', [batchId]);
  if (!batch) return { error: 'Batch not found.' };

  const row = await queryOne<{ id: string; created: boolean }>(
    `INSERT INTO enrollments (user_id, batch_id, expires_at, enrolled_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, batch_id) DO UPDATE SET status = 'allowed', expires_at = EXCLUDED.expires_at
     RETURNING id, (xmax = 0) AS created`,
    [student.id, batchId, expires, admin.id]
  );
  await audit(admin.id, row!.created ? 'enroll' : 're-enroll', 'enrollment', Number(row!.id), {
    userId: Number(student.id),
    batchId,
    expires,
  });
  revalidatePath(`/admin/batches/${batchId}`);
  revalidatePath('/dashboard');
  return { done: `${student.name} can now open this batch.` };
}

export async function setEnrollmentStatus(id: number, status: 'allowed' | 'blocked'): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (status !== 'allowed' && status !== 'blocked') return { ok: false, error: 'Unknown status.' };
  const row = await queryOne<{ batch_id: string }>(
    'UPDATE enrollments SET status = $2 WHERE id = $1 RETURNING batch_id',
    [id, status]
  );
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, status === 'blocked' ? 'block' : 'allow', 'enrollment', id);
  revalidatePath(`/admin/batches/${row.batch_id}`);
  revalidatePath('/dashboard');
  return { ok: true };
}

// ── Live Zoom classes ────────────────────────────────────────────────────────

/** Schedules a Zoom meeting and adds it as a 'live' item in the section. `when` is Pakistan time from a datetime-local input. */
export async function scheduleLiveClass(sectionId: number, title: string, when: string, durationMin: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const { zoomConfigured, createMeeting } = await import('@/lib/zoom');
  if (!zoomConfigured()) return { ok: false, error: 'Zoom keys are not set on the server yet.' };
  const t = cleanTitle(title);
  if (!t) return { ok: false, error: 'Write a title (up to 150 characters).' };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(when || ''))) return { ok: false, error: 'Pick the date and time.' };
  const start = new Date(`${when}:00+05:00`);
  if (Number.isNaN(start.getTime())) return { ok: false, error: 'Pick the date and time.' };
  if (start.getTime() < Date.now() - 10 * 60_000) return { ok: false, error: 'That time has already passed.' };
  const dur = Math.round(Number(durationMin));
  if (!Number.isFinite(dur) || dur < 10 || dur > 600) return { ok: false, error: 'Length must be 10 to 600 minutes.' };

  const section = await queryOne<{ batch_id: string }>(
    'SELECT s.batch_id FROM sections x JOIN subjects s ON s.id = x.subject_id WHERE x.id = $1 AND NOT x.archived',
    [sectionId]
  );
  if (!section) return { ok: false, error: 'Section not found.' };

  let meeting;
  try {
    meeting = await createMeeting(t, start.toISOString().replace(/\.\d{3}Z$/, 'Z'), dur);
  } catch (e) {
    console.error(e);
    return { ok: false, error: 'Zoom did not accept the class. Check the Zoom keys and try again.' };
  }

  const row = await queryOne<{ id: string }>(
    `INSERT INTO activities (section_id, kind, title, created_by, sort)
     VALUES ($1, 'live', $2, $3, COALESCE((SELECT MAX(sort) + 1 FROM activities WHERE section_id = $1), 0))
     RETURNING id`,
    [sectionId, t, admin.id]
  );
  const id = Number(row!.id);
  await query(
    `INSERT INTO live_classes (activity_id, zoom_meeting_id, zoom_passcode, start_at, duration_min) VALUES ($1, $2, $3, $4, $5)`,
    [id, String(meeting.id), meeting.password ?? '', start.toISOString(), dur]
  );
  await audit(admin.id, 'create', 'activity', id, { kind: 'live', title: t, start: start.toISOString(), duration: dur, meeting: String(meeting.id) });
  refresh(Number(section.batch_id));
  revalidatePath('/dashboard');
  return { ok: true, id };
}
