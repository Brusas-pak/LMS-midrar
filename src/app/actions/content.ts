'use server';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import type { ActionResult } from './courses';
import { setAccessDate } from '@/lib/accessRequests';
import { changeLive, createLive, removeActivity } from '@/lib/liveCore';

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

/**
 * Removes the item from the course (kept in the database and the file stays in storage, so it can be brought back).
 * For a live class the meeting is also deleted in Zoom, so the link stops working there too.
 */
export async function archiveActivity(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  return removeActivity(admin.id, id);
}

/** Show/hide for students, allow/stop downloads, or make it a public demo. Live classes and exams can never be demos. */
export async function setActivityFlag(id: number, flag: 'visible' | 'allow_download' | 'is_demo', value: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const column = flag === 'visible' ? 'visible' : flag === 'is_demo' ? 'is_demo' : 'allow_download'; // fixed list, never from input
  const only = column === 'is_demo' ? "AND kind NOT IN ('live', 'exam')" : '';
  const row = await queryOne(`UPDATE activities SET ${column} = $2 WHERE id = $1 AND NOT archived ${only} RETURNING id`, [id, !!value]);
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

// ── Enrollments (enrolling itself is enrollUser in actions/users.ts) ─────────────────────────────────────────────────────

export async function setEnrollmentStatus(id: number, status: 'allowed' | 'blocked'): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (status !== 'allowed' && status !== 'blocked') return { ok: false, error: 'Unknown status.' };
  const row = await queryOne<{ batch_id: string; user_id: string }>(
    'UPDATE enrollments SET status = $2 WHERE id = $1 RETURNING batch_id, user_id',
    [id, status]
  );
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, status === 'blocked' ? 'block' : 'allow', 'enrollment', id);
  revalidatePath(`/admin/batches/${row.batch_id}`);
  revalidatePath(`/admin/users/${row.user_id}`);
  revalidatePath('/dashboard');
  return { ok: true };
}

/** Changes one student's last day in a batch (null = no limit). Rules in lib/accessRequests. */
export async function setEnrollmentAccess(id: number, until: string | null): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const r = await setAccessDate(admin.id, id, until);
  if (!r.ok) return r;
  revalidatePath(`/admin/batches/${r.batchId}`);
  revalidatePath(`/admin/users/${r.userId}`);
  revalidatePath('/dashboard');
  return { ok: true };
}

// ── Live Zoom classes ────────────────────────────────────────────────────────

/**
 * Admin: changes a live class's title, time and length, in Zoom too. If the meeting was deleted in Zoom,
 * a new one is made on the same account and the class uses it from now on.
 */
export async function updateLiveClass(activityId: number, title: string, when: string, durationMin: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  return changeLive(admin.id, activityId, title, when, durationMin);
}

/** Schedules a Zoom meeting and adds it as a 'live' item in the section. `when` is Pakistan time from a datetime-local input. */
export async function scheduleLiveClass(
  sectionId: number,
  title: string,
  when: string,
  durationMin: number,
  opts: { account?: number | null; record?: boolean; autoAdd?: boolean } = {}
): Promise<ActionResult> {
  const admin = await requireUser('admin');
  return createLive(admin.id, sectionId, title, when, durationMin, opts);
}
