import 'server-only';
import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';

/**
 * Live class work without a browser session, shared by the staff panel's server actions and the WhatsApp agent.
 * Not a 'use server' file, so none of this can be called from a browser: callers check who is acting first.
 */
type Result = { ok: true; id?: number } | { ok: false; error: string };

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

export async function removeActivity(adminId: number, id: number): Promise<Result> {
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
  await audit(adminId, 'archive', 'activity', id, { title: row.title, ...(zoomNote ? { zoomDeleted: zoomNote } : {}) });
  refresh(await batchOfActivity(id));
  return { ok: true };
}

export async function changeLive(adminId: number, activityId: number, title: string, when: string, durationMin: number): Promise<Result> {
  const id = Math.trunc(Number(activityId));
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Class not found.' };
  const t = cleanTitle(title);
  if (!t) return { ok: false, error: 'Write a title (up to 150 characters).' };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(when || ''))) return { ok: false, error: 'Pick the date and time.' };
  const start = new Date(`${when}:00+05:00`);
  if (Number.isNaN(start.getTime())) return { ok: false, error: 'Pick the date and time.' };
  const dur = Math.round(Number(durationMin));
  if (!Number.isFinite(dur) || dur < 10 || dur > 600) return { ok: false, error: 'Length must be 10 to 600 minutes.' };

  const row = await queryOne<{ batch_id: string; zoom_meeting_id: string; zoom_account_id: string | null; cloud_recording: boolean; start_at: Date | string; lead_min: number; duration_min: number }>(
    `SELECT s.batch_id, l.zoom_meeting_id, l.zoom_account_id, l.cloud_recording, l.start_at, l.lead_min, l.duration_min
       FROM activities a JOIN live_classes l ON l.activity_id = a.id
       JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
      WHERE a.id = $1 AND a.kind = 'live' AND NOT a.archived AND NOT l.zoom_deleted`,
    [id]
  );
  if (!row) return { ok: false, error: 'Class not found.' };
  const moved = new Date(row.start_at).getTime() !== start.getTime();
  if (moved && start.getTime() < Date.now() - 10 * 60_000) return { ok: false, error: 'That time has already passed.' };
  // A class whose join is already open (students may be in it) keeps its start time: moving it would close Join
  // for students still coming and hide the LIVE mark while the class runs in Zoom. Title and length can still change.
  const oldStart = new Date(row.start_at).getTime();
  const oldLead = Number(row.lead_min ?? 15);
  if (moved && Date.now() >= oldStart - oldLead * 60_000 && Date.now() <= oldStart + Number(row.duration_min) * 60_000)
    return { ok: false, error: 'This class is open now and students may be in it, so its time cannot move. You can still change its title or make it longer. To hold it at another time, add a new class.' };

  const account = row.zoom_account_id === null ? null : Number(row.zoom_account_id);
  const lead = Number(row.lead_min ?? 15);
  const iso = new Date(start.getTime() - lead * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const { updateMeeting, createMeeting, isMissingMeeting } = await import('@/lib/zoom');
  let meetingId = row.zoom_meeting_id;
  let passcode: string | null = null;
  try {
    await updateMeeting(meetingId, t, iso, dur + lead, account);
  } catch (e) {
    if (!isMissingMeeting(e)) {
      console.error(e);
      if (/scopes/i.test(String((e as Error)?.message ?? ''))) {
        return { ok: false, error: 'The Zoom app needs the scope meeting:update:meeting:admin to change a class. Add it in the Zoom Marketplace app, then try again.' };
      }
      return { ok: false, error: 'Zoom did not accept the change. Try again in a minute.' };
    }
    // Deleted in Zoom: make a new meeting for this class.
    try {
      const m = await createMeeting(t, iso, dur + lead, { account, record: row.cloud_recording });
      meetingId = String(m.id);
      passcode = m.password ?? '';
    } catch (e2) {
      console.error(e2);
      return { ok: false, error: 'The meeting was deleted in Zoom and a new one could not be made. Check the Zoom keys.' };
    }
  }
  await query('UPDATE activities SET title = $2 WHERE id = $1', [id, t]);
  await query(
    `UPDATE live_classes SET start_at = $2, duration_min = $3, zoom_meeting_id = $4, zoom_passcode = COALESCE($5, zoom_passcode)${moved || passcode !== null ? ', host_started_at = NULL, host_left_at = NULL, host_seen_at = NULL, on_air_at = NULL, app_at = NULL' : ''}
      WHERE activity_id = $1`,
    [id, start.toISOString(), dur, meetingId, passcode]
  );
  const { forgetStatus } = await import('@/lib/live');
  forgetStatus(row.zoom_meeting_id);
  forgetStatus(meetingId);
  await audit(adminId, 'update', 'activity', id, { kind: 'live', title: t, start: start.toISOString(), duration: dur, meeting: meetingId, newMeeting: passcode !== null });
  refresh(Number(row.batch_id));
  revalidatePath('/dashboard');
  revalidatePath('/admin');
  return { ok: true };
}

export async function createLive(
  adminId: number,
  sectionId: number,
  title: string,
  when: string,
  durationMin: number,
  opts: { account?: number | null; record?: boolean; autoAdd?: boolean } = {}
): Promise<Result> {
  const account = opts.account == null ? null : Math.trunc(Number(opts.account));
  if (account !== null && !(await queryOne('SELECT 1 FROM zoom_accounts WHERE id = $1 AND active', [account]))) {
    return { ok: false, error: 'That Zoom account is not available.' };
  }
  const record = !!opts.record || !!opts.autoAdd;
  const autoAdd = record; // one choice for the office: a recorded class always comes into its section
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

  // The Zoom meeting (the link) starts 15 minutes before the class, 30 for the first class of a new batch.
  // Students may join from that same moment.
  const earlier = await queryOne(
    `SELECT 1 FROM live_classes l JOIN activities a ON a.id = l.activity_id
       JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
      WHERE s.batch_id = $1 AND NOT a.archived LIMIT 1`,
    [section.batch_id]
  );
  const lead = earlier ? 15 : 30;
  const linkAt = new Date(start.getTime() - lead * 60_000);
  let meeting;
  try {
    meeting = await createMeeting(t, linkAt.toISOString().replace(/\.\d{3}Z$/, 'Z'), dur + lead, { account, record });
  } catch (e) {
    console.error(e);
    return { ok: false, error: 'Zoom did not accept the class. Check the Zoom keys and try again.' };
  }

  const row = await queryOne<{ id: string }>(
    `INSERT INTO activities (section_id, kind, title, created_by, sort)
     VALUES ($1, 'live', $2, $3, COALESCE((SELECT MAX(sort) + 1 FROM activities WHERE section_id = $1), 0))
     RETURNING id`,
    [sectionId, t, adminId]
  );
  const id = Number(row!.id);
  await query(
    `INSERT INTO live_classes (activity_id, zoom_meeting_id, zoom_passcode, start_at, duration_min, zoom_account_id, cloud_recording, auto_add_recording, lead_min)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, String(meeting.id), meeting.password ?? '', start.toISOString(), dur, account, record, autoAdd, lead]
  );
  await audit(adminId, 'create', 'activity', id, { kind: 'live', title: t, start: start.toISOString(), duration: dur, meeting: String(meeting.id), account, record, autoAdd });
  refresh(Number(section.batch_id));
  revalidatePath('/dashboard');
  return { ok: true, id };
}
