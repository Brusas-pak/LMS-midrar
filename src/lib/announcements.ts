import 'server-only';
import { audit, query, queryOne } from '@/lib/db';
import { newWhen, parseCommand } from '@/lib/agentCommands';
import { CANCELLED, similarity } from '@/lib/scheduleParse';
import { ORIENTATION, zoomLink } from '@/lib/openMeeting';
import { whenText } from '@/lib/noticeText';
import { notifyOnce } from '@/lib/push';
import { tellStudents } from '@/lib/studentUpdates';
import type { PlanRow } from '@/lib/scheduleCore';

/**
 * Things for every student at once, whatever their course: an orientation on the office's own Zoom link, or a notice.
 * They are not classes of a batch: no attendance, no recording, and Join opens the real Zoom app.
 */
type Row = { id: string; title: string; body: string; start_at: Date | string | null; link: string; until: Date | string; created_at: Date | string };
export type OpenItem = { id: number; title: string; body: string; start_at: string | null; link: string };

/** A Zoom invitation has no length: it stays up this long after its start. */
const SHOWN_AFTER = 90;
const WHEN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const pkLocal = (d: Date | string) => new Date(new Date(d).getTime() + 5 * 3600_000).toISOString().slice(0, 16);
const todayPk = () => pkLocal(new Date()).slice(0, 10);

const listRows = () =>
  query<Row>('SELECT id, title, body, start_at, link, until, created_at FROM announcements WHERE NOT archived AND until > now() ORDER BY start_at NULLS LAST, id LIMIT 20');

export async function openItems(): Promise<OpenItem[]> {
  return (await listRows()).map((r) => ({ id: Number(r.id), title: r.title, body: r.body, link: r.link, start_at: r.start_at ? new Date(r.start_at).toISOString() : null }));
}

const allStudents = async () => (await query<{ id: string }>("SELECT id FROM users WHERE role = 'student' AND active")).map((r) => Number(r.id));

/** The words on the phone. `soon`: a few minutes before it starts. */
function words(r: Row, soon = false) {
  if (!r.start_at) return { title: r.title, body: r.body };
  const at = whenText(pkLocal(r.start_at), todayPk());
  return soon
    ? { title: `Starting soon: ${r.title}`, body: `${at}. Open to every student. Tap, then press Join on Zoom.` }
    : { title: r.title, body: `${pkLocal(r.start_at).slice(0, 10) === todayPk() ? 'Today, ' : ''}${at}, live on Zoom. Open to every student.` };
}
/** A new time is a new key, so the students hear of it again. */
const keyOf = (r: Row, kind: 'new' | 'day' | 'soon') => `open-${kind}-${r.id}-${r.start_at ? Math.floor(new Date(r.start_at).getTime() / 60_000) : 0}`;
const URL_ = '/dashboard?view=reminders';

/** Reminders of one round for the student's phone (lib/pushReminders sends each key once). */
export async function openDue(): Promise<{ key: string; title: string; body: string; url: string; tag: string }[]> {
  const today = todayPk();
  return (await listRows()).flatMap((r) => {
    if (r.start_at && new Date(r.start_at).getTime() < Date.now()) return [];
    const out = [{ key: keyOf(r, 'new'), ...words(r), url: URL_, tag: `open-${r.id}` }];
    // Told on an earlier day: said once more on the morning itself.
    if (r.start_at && pkLocal(r.start_at).slice(0, 10) === today && pkLocal(r.created_at).slice(0, 10) < today) out.push({ ...out[0], key: keyOf(r, 'day') });
    return out;
  });
}

/** 15 minutes before: every student's phone, once. */
export async function sendOpenSoon() {
  const rows = (await listRows()).filter((r) => r.start_at && Math.abs(new Date(r.start_at).getTime() - Date.now() - 5 * 60_000) <= 10 * 60_000);
  if (!rows.length) return;
  const ids = await allStudents();
  for (const r of rows) await notifyOnce(ids, keyOf(r, 'soon'), { ...words(r, true), url: URL_, tag: `open-${r.id}` });
}

/** Saves one confirmed line and tells every student. Checks everything again: the line may come from a browser. */
export async function saveOpen(adminId: number, r: PlanRow): Promise<{ ok: boolean; text: string }> {
  const title = String(r.title ?? '').replace(/\s+/g, ' ').trim();
  if (title.length < 2 || title.length > 120) return { ok: false, text: 'Write a name for it (up to 120 characters).' };
  if (!r.link) {
    const body = String(r.notice ?? '').trim().slice(0, 600);
    if (body.length < 2) return { ok: false, text: 'Write the notice.' };
    if ((await listRows()).some((x) => !x.start_at && x.body === body)) return { ok: false, text: 'Already sent: students see it now.' };
    const row = await queryOne<Row>(
      `INSERT INTO announcements (title, body, until, created_by) VALUES ($1, $2, now() + interval '24 hours', $3) RETURNING id, title, body, start_at, link, until, created_at`,
      [title, body, adminId]
    );
    await audit(adminId, 'create', 'announcement', Number(row!.id), { title });
    await notifyOnce(await allStudents(), keyOf(row!, 'new'), { ...words(row!), url: URL_, tag: `open-${row!.id}` }, true);
    return { ok: true, text: 'Notice sent to every student.' };
  }
  const z = zoomLink(r.link);
  if (!z) return { ok: false, text: 'This is not a Zoom join link.' };
  if (!WHEN.test(String(r.when)) || Number.isNaN(Date.parse(`${r.when}:00+05:00`))) return { ok: false, text: 'Date or time missing: set it.' };
  const start = new Date(`${r.when}:00+05:00`);
  if (start.getTime() < Date.now()) return { ok: false, text: 'That time has already passed.' };
  if (start.getTime() > Date.now() + 366 * 86_400_000) return { ok: false, text: 'That date is more than a year away: check it.' };
  // The same meeting sent again (or opened for a change) takes the first one's place.
  const old = await queryOne<Row>('SELECT id, title, body, start_at, link, until, created_at FROM announcements WHERE NOT archived AND until > now() AND start_at IS NOT NULL AND (id = $1 OR meeting = $2) ORDER BY (id = $1) DESC, id DESC LIMIT 1', [
    r.existingId ?? 0,
    z.meeting,
  ]);
  if (old && old.title === title && old.link === z.link && new Date(old.start_at!).getTime() === start.getTime()) return { ok: false, text: 'Already sent: students see it now.' };
  const vals = [title, start.toISOString(), z.link, z.meeting, SHOWN_AFTER];
  const row = old
    ? await queryOne<Row>(
        'UPDATE announcements SET title = $1, start_at = $2::timestamptz, link = $3, meeting = $4, until = $2::timestamptz + make_interval(mins => $5) WHERE id = $6 RETURNING id, title, body, start_at, link, until, created_at',
        [...vals, old.id]
      )
    : await queryOne<Row>(
        'INSERT INTO announcements (title, start_at, link, meeting, until, created_by) VALUES ($1, $2::timestamptz, $3, $4, $2::timestamptz + make_interval(mins => $5), $6) RETURNING id, title, body, start_at, link, until, created_at',
        [...vals, adminId]
      );
  await audit(adminId, old ? 'update' : 'create', 'announcement', Number(row!.id), { title, at: r.when });
  const w = words(row!);
  await notifyOnce(await allStudents(), keyOf(row!, 'new'), { ...w, title: old ? `New time: ${title}` : w.title, url: URL_, tag: `open-${row!.id}` }, true);
  return { ok: true, text: old ? 'Changed. Every student is told.' : 'Every student is told, with a Join on Zoom button.' };
}

/** Takes it off. A Zoom meeting that has not started yet: the students are told it is cancelled. */
export async function dropOpen(adminId: number, id: number): Promise<{ ok: boolean; text: string }> {
  const row = await queryOne<Row>('UPDATE announcements SET archived = true WHERE id = $1 AND NOT archived RETURNING id, title, body, start_at, link, until, created_at', [Math.trunc(Number(id)) || 0]);
  if (!row) return { ok: false, text: 'Already taken off.' };
  await audit(adminId, 'archive', 'announcement', Number(row.id), { title: row.title });
  if (!row.start_at || new Date(row.start_at).getTime() < Date.now()) return { ok: true, text: 'Hidden from the students.' };
  await tellStudents(await allStudents(), {
    about: `open-${row.id}`, cat: 'class', title: `Cancelled: ${row.title}`.slice(0, 80), body: `It was planned for ${whenText(pkLocal(row.start_at), todayPk())}.`, url: URL_,
  });
  return { ok: true, text: 'Cancelled. Every student is told.' };
}

/** A line to change or cancel one that is up. */
export function openRow(x: OpenItem, action: 'open' | 'openoff', when: string, on = true, note = ''): PlanRow {
  return {
    key: `o${x.id}`, action, on, heading: 'Every student', topic: x.title, instructor: '', batchId: null, batchLabel: '', subjectId: null, msgKind: action === 'open' ? 'revised' : 'cancelled',
    existingId: x.id, existingLabel: x.start_at ? whenText(pkLocal(x.start_at), todayPk()) : '', title: x.title, when, minutes: 60, record: false, autoAdd: false, account: null, notify: true, notice: x.body, note, link: x.link,
  };
}

export async function openRowById(id: number): Promise<PlanRow | null> {
  const x = (await openItems()).find((i) => i.id === id && i.start_at);
  return x ? openRow(x, 'open', pkLocal(x.start_at!)) : null;
}

/** "Orientation cancel", "Zakat orientation 7 baje kar do": the lines that do it, or null when it is not about one that is up. */
export async function openOrder(text: string): Promise<PlanRow[] | null> {
  if (!ORIENTATION.test(text)) return null;
  const c = text.length <= 300 ? parseCommand(text) : null;
  const cancel = c ? c.verb === 'cancel' : CANCELLED.test(text);
  if (!c && !cancel) return null;
  let list = (await openItems()).filter((x) => x.start_at && x.link);
  if (!list.length) return null;
  const said = (x: OpenItem) => x.title.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && w !== 'orientation').some((w) => text.toLowerCase().split(/[^a-z0-9]+/).some((t) => similarity(w, t) >= 0.75));
  const named = list.filter(said);
  if (named.length) list = named;
  return list.flatMap((x) => {
    const now = pkLocal(x.start_at!);
    const when = cancel || !c ? now : newWhen(c, now, todayPk());
    return when ? [openRow(x, cancel ? 'openoff' : 'open', when, list.length === 1)] : [];
  });
}
