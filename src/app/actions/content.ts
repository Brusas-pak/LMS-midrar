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

/**
 * Removes the item from the course (kept in the database and the file stays in storage, so it can be brought back).
 * For a live class the meeting is also deleted in Zoom, so the link stops working there too.
 */
export async function archiveActivity(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const item = await queryOne<{ kind: string }>('SELECT kind FROM activities WHERE id = $1 AND NOT archived', [id]);
  if (!item) return { ok: false, error: 'Not found.' };
  let zoomNote = '';
  if (item.kind === 'live') {
    const live = await queryOne<{ zoom_meeting_id: string; zoom_account_id: string | null; zoom_deleted: boolean }>(
      'SELECT zoom_meeting_id, zoom_account_id, zoom_deleted FROM live_classes WHERE activity_id = $1',
      [id]
    );
    if (live && !live.zoom_deleted) {
      const { deleteMeeting, zoomConfigured } = await import('@/lib/zoom');
      if (!zoomConfigured()) return { ok: false, error: 'Zoom keys are not set, so the meeting cannot be deleted in Zoom.' };
      try {
        await deleteMeeting(live.zoom_meeting_id, live.zoom_account_id === null ? null : Number(live.zoom_account_id));
      } catch (e) {
        console.error(e);
        const scope = /scopes/i.test(String((e as Error)?.message));
        return {
          ok: false,
          error: scope
            ? 'The Zoom app is not allowed to delete meetings yet: add the scope meeting:delete:meeting:admin in the Zoom Marketplace app. Nothing was changed.'
            : 'Zoom did not delete the meeting. Nothing was changed; try again.',
        };
      }
      await query('UPDATE live_classes SET zoom_deleted = true WHERE activity_id = $1', [id]);
      zoomNote = live.zoom_meeting_id;
    }
  }
  const row = await queryOne<{ title: string }>('UPDATE activities SET archived = true WHERE id = $1 RETURNING title', [id]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, 'archive', 'activity', id, { title: row.title, ...(zoomNote ? { zoomDeleted: zoomNote } : {}) });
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

// ── Live Zoom classes ────────────────────────────────────────────────────────

/** Schedules a Zoom meeting and adds it as a 'live' item in the section. `when` is Pakistan time from a datetime-local input. */
export async function scheduleLiveClass(
  sectionId: number,
  title: string,
  when: string,
  durationMin: number,
  opts: { account?: number | null; record?: boolean; autoAdd?: boolean } = {}
): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const account = opts.account == null ? null : Math.trunc(Number(opts.account));
  if (account !== null && !(await queryOne('SELECT 1 FROM zoom_accounts WHERE id = $1 AND active', [account]))) {
    return { ok: false, error: 'That Zoom account is not available.' };
  }
  const autoAdd = !!opts.autoAdd;
  const record = !!opts.record || autoAdd; // uploading a recording needs one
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
    meeting = await createMeeting(t, start.toISOString().replace(/\.\d{3}Z$/, 'Z'), dur, { account, record });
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
    `INSERT INTO live_classes (activity_id, zoom_meeting_id, zoom_passcode, start_at, duration_min, zoom_account_id, cloud_recording, auto_add_recording)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, String(meeting.id), meeting.password ?? '', start.toISOString(), dur, account, record, autoAdd]
  );
  await audit(admin.id, 'create', 'activity', id, { kind: 'live', title: t, start: start.toISOString(), duration: dur, meeting: String(meeting.id), account, record, autoAdd });
  refresh(Number(section.batch_id));
  revalidatePath('/dashboard');
  return { ok: true, id };
}
