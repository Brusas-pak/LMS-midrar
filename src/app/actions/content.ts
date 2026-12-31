'use server';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { canChangeItem, folderToAdd } from '@/lib/access';
import { hit, waitText } from '@/lib/rateLimit';
import type { ActionResult } from './courses';
import { setAccessDate } from '@/lib/accessRequests';
import { changeLive, createLive, removeActivity } from '@/lib/liveCore';
import { formatClassTime } from '@/lib/live';
import { batchName, batchStudents, tellStudents } from '@/lib/studentUpdates';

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

/** A web link as it is stored, or what is wrong with it. */
function webLink(url: string): { url: string } | { error: string } {
  let u: URL;
  try {
    u = new URL(String(url || '').trim());
  } catch {
    return { error: 'Paste a full link starting with https://' };
  }
  return u.protocol === 'https:' || u.protocol === 'http:' ? { url: u.toString() } : { error: 'Only web links (https://) are allowed.' };
}

export async function addLink(sectionId: number, title: string, url: string): Promise<ActionResult> {
  const admin = await requireUser('admin', 'trainer');
  const v = await hit('upload', admin.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const t = cleanTitle(title);
  if (!t) return { ok: false, error: 'Write a title (up to 150 characters).' };
  const link = webLink(url);
  if ('error' in link) return { ok: false, error: link.error };

  const section = await folderToAdd(admin, sectionId);
  if (!section) return { ok: false, error: admin.role === 'admin' ? 'Section not found.' : 'The office has not opened this folder to you.' };
  const row = await queryOne<{ id: string }>(
    `INSERT INTO activities (section_id, kind, title, url, created_by, sort)
     VALUES ($1, 'link', $2, $3, $4, COALESCE((SELECT MAX(sort) + 1 FROM activities WHERE section_id = $1), 0))
     RETURNING id`,
    [sectionId, t, link.url, admin.id]
  );
  const id = Number(row!.id);
  await audit(admin.id, 'create', 'activity', id, { kind: 'link', title: t, url: link.url });
  refresh(Number(section.batch_id));
  return { ok: true, id };
}

/**
 * The edit window of a file, a link or an exam, saved in one go. What does not belong to the item's kind is ignored:
 * only a video can be put out as a free demo, only a file can be downloaded, only a link has an address.
 */
export async function updateItem(id: number, v: { title: string; url?: string; visible?: boolean; demo?: boolean; download?: boolean }): Promise<ActionResult> {
  const admin = await requireUser('admin', 'trainer');
  if (!(await canChangeItem(admin, id))) return { ok: false, error: 'Only the office can change this item.' };
  const t = cleanTitle(v?.title);
  if (!t) return { ok: false, error: 'Write a title (up to 150 characters).' };
  const was = await queryOne<{ kind: string; title: string; url: string | null; visible: boolean; is_demo: boolean; allow_download: boolean }>(
    "SELECT kind, title, url, visible, is_demo, allow_download FROM activities WHERE id = $1 AND NOT archived AND kind <> 'live'",
    [Math.trunc(Number(id)) || 0]
  );
  if (!was) return { ok: false, error: 'Not found.' };
  const link = was.kind === 'link' && v.url !== undefined ? webLink(v.url) : null;
  if (link && 'error' in link) return { ok: false, error: link.error };
  const flag = (x: unknown, old: boolean) => (typeof x === 'boolean' ? x : old);
  const now = {
    title: t,
    url: link ? link.url : was.url,
    visible: flag(v.visible, was.visible),
    // A free demo is public: the office decides that.
    is_demo: admin.role !== 'admin' ? was.is_demo : was.kind === 'video' ? flag(v.demo, was.is_demo) : was.is_demo && v.demo !== false,
    allow_download: ['link', 'exam'].includes(was.kind) ? was.allow_download : flag(v.download, was.allow_download),
  };
  await query('UPDATE activities SET title = $2, url = $3, visible = $4, is_demo = $5, allow_download = $6 WHERE id = $1', [id, now.title, now.url, now.visible, now.is_demo, now.allow_download]);
  const changed = Object.fromEntries((Object.keys(now) as (keyof typeof now)[]).filter((k) => now[k] !== was[k]).map((k) => [k, { from: was[k], to: now[k] }]));
  if (Object.keys(changed).length) await audit(admin.id, 'update', 'activity', id, changed);
  refresh(await batchOfActivity(id));
  return { ok: true };
}

/**
 * Removes the item from the course (kept in the database and the file stays in storage, so it can be brought back).
 * For a live class the meeting is also deleted in Zoom, so the link stops working there too.
 */
export async function archiveActivity(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin', 'trainer');
  if (!(await canChangeItem(admin, id))) return { ok: false, error: 'Only the office can remove this item.' };
  const was = await liveOf(id);
  const r = await removeActivity(admin.id, id);
  if (r.ok && was && was.start > Date.now()) await tellClass(id, was, 'Class cancelled');
  return r;
}

/** Show/hide for students, allow/stop downloads, or make it a public demo. Live classes and exams can never be demos. */
export async function setActivityFlag(id: number, flag: 'visible' | 'allow_download' | 'is_demo', value: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin', 'trainer');
  if (!(await canChangeItem(admin, id)) || (flag === 'is_demo' && admin.role !== 'admin')) return { ok: false, error: 'Only the office can change this.' };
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

/**
 * Office: the folders of a subject in which its teacher may add files and links; the others are closed to them.
 * `everywhere`: the folders of the same names in every subject of the batch get the same answer.
 */
export async function setTeacherFolders(subjectId: number, open: number[], everywhere = false): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const id = Math.trunc(Number(subjectId)) || 0;
  const ids = Array.isArray(open) ? open.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 100) : [];
  const subject = await queryOne<{ batch_id: string }>('SELECT batch_id FROM subjects WHERE id = $1 AND NOT archived', [id]);
  if (!subject) return { ok: false, error: 'Subject not found.' };
  const changed = await query<{ id: string; teacher_adds: boolean }>(
    `UPDATE sections x SET teacher_adds = w.yes
       FROM (SELECT t.id, lower(btrim(t.title)) AS name, t.id = ANY($2::bigint[]) AS yes FROM sections t WHERE t.subject_id = $1 AND NOT t.archived) w
      WHERE NOT x.archived AND x.teacher_adds IS DISTINCT FROM w.yes
        AND (x.id = w.id OR ($3::boolean AND x.subject_id <> $1 AND lower(btrim(x.title)) = w.name
             AND x.subject_id IN (SELECT o.id FROM subjects o WHERE o.batch_id = $4 AND NOT o.archived)))
      RETURNING x.id, x.teacher_adds`,
    [id, ids, everywhere === true, subject.batch_id]
  );
  if (changed.length)
    await audit(admin.id, 'update', 'subject', id, { teacherAdds: changed.filter((c) => c.teacher_adds).map((c) => Number(c.id)), teacherStops: changed.filter((c) => !c.teacher_adds).map((c) => Number(c.id)) });
  refresh(Number(subject.batch_id));
  return { ok: true };
}

// ── Enrollments (enrolling itself is enrollUser in actions/users.ts) ─────────────────────────────────────────────────────

export async function setEnrollmentStatus(id: number, status: 'allowed' | 'blocked'): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (status !== 'allowed' && status !== 'blocked') return { ok: false, error: 'Unknown status.' };
  const row = await queryOne<{ batch_id: string; user_id: string; was: string }>(
    `WITH o AS (SELECT id, status FROM enrollments WHERE id = $1 FOR UPDATE)
     UPDATE enrollments e SET status = $2 FROM o WHERE e.id = o.id RETURNING e.batch_id, e.user_id, o.status AS was`,
    [id, status]
  );
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, status === 'blocked' ? 'block' : 'allow', 'enrollment', id);
  if (row.was !== status)
    await tellStudents([Number(row.user_id)], { about: `course-${row.batch_id}`, cat: 'access', body: await batchName(Number(row.batch_id)), ...(status === 'blocked'
      ? { title: 'Course access stopped', url: '/dashboard/support' }
      : { title: 'Your course is open again', url: `/learn/${row.batch_id}` }) });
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

/** A class students can see: its title, start and batch. The Daily schedule writes its own reminders (lib/scheduleCore). */
async function liveOf(id: number) {
  const r = await queryOne<{ title: string; start_at: Date | string; batch_id: string }>(
    `SELECT a.title, l.start_at, s.batch_id FROM activities a JOIN live_classes l ON l.activity_id = a.id
       JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id WHERE a.id = $1 AND a.visible AND NOT a.archived`,
    [Math.trunc(Number(id)) || 0]
  );
  return r && { title: r.title, start: new Date(r.start_at).getTime(), batchId: Number(r.batch_id) };
}
const tellClass = async (id: number, c: { title: string; start: number; batchId: number }, title: string) =>
  tellStudents(await batchStudents(c.batchId), { about: `lesson-${id}`, cat: 'class', title, body: `${c.title} · ${formatClassTime(new Date(c.start))}`, url: `/learn/${c.batchId}?tab=live`, batchId: c.batchId });

// ── Live Zoom classes ────────────────────────────────────────────────────────

/**
 * Admin: changes a live class's title, time and length, in Zoom too. If the meeting was deleted in Zoom,
 * a new one is made on the same account and the class uses it from now on.
 */
export async function updateLiveClass(activityId: number, title: string, when: string, durationMin: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const was = await liveOf(activityId);
  const r = await changeLive(admin.id, activityId, title, when, durationMin);
  if (r.ok && was) {
    const now = await liveOf(activityId);
    if (now && now.start !== was.start) await tellClass(activityId, now, 'Class time changed');
  }
  return r;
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
  const r = await createLive(admin.id, sectionId, title, when, durationMin, opts);
  const id = r.ok ? Number(r.id ?? 0) : 0;
  const made = id ? await liveOf(id) : null;
  if (made && made.start > Date.now()) await tellClass(id, made, 'New live class');
  return r;
}
