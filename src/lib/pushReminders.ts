import 'server-only';
import { query } from '@/lib/db';
import { myBatches, OPEN_ROW } from '@/lib/access';
import { openDue, sendOpenSoon } from '@/lib/announcements';
import { cardsToReview } from '@/lib/flashcards';
import { listInvoices, money } from '@/lib/invoices';
import { classStatus, formatClassTime } from '@/lib/live';
import { KIND_LABEL, type NoticeKind } from '@/lib/noticeText';
import { anyPush, DEVICE_ON, notify, notifyOnce, type PushMessage } from '@/lib/push';
import { examsToTake, lorNotes, pkTime } from '@/lib/studentNotes';

const g = globalThis as unknown as { __pushRemindAt?: number; __pushNotesAt?: number };

/** Who may open this batch now and would get the reminder (students only). */
const STUDENTS_OF = `SELECT e.user_id FROM enrollments e JOIN batches b ON b.id = e.batch_id
  JOIN users u ON u.id = e.user_id AND u.role = 'student' AND u.active
 WHERE e.batch_id = $1 AND ${OPEN_ROW}`;

const usersOf = async (sql: string, v: string) => (await query<{ user_id: string }>(sql, [v])).map((r) => Number(r.user_id));
/** Students who have joined this class (a row is made when they enter). */
const inClass = (activityId: string) => usersOf('SELECT DISTINCT user_id FROM live_attendance WHERE activity_id = $1::bigint', activityId);
/** Students already told that this class is live. */
const toldLive = (activityId: string) => usersOf("SELECT user_id FROM push_sent WHERE key = 'live-' || $1::text", activityId);

/**
 * Timed phone reminders, each sent once per student (push_sent):
 * - a class's join has just opened (its Zoom link's own start, 15 or 30 minutes before);
 * - the teacher has started the class (live now);
 * - an LoR viva: its join has opened, and the viva time itself;
 * - an exam has just opened (in the last 30 minutes, and still open);
 * - every other reminder on the student's dashboard (sendDashboardReminders below).
 * Called every minute by the background tick (demo: the cron tick; company server: its own loop).
 */
export async function sendDueReminders() {
  if (!anyPush()) return;
  const now = Date.now();
  if (g.__pushRemindAt && now - g.__pushRemindAt < 50_000) return;
  g.__pushRemindAt = now;
  await sendVivaReminders();
  try {
    await sendOpenSoon();
    // Live now: only classes not announced yet, so Zoom is asked about a class only until it starts.
    const waiting = await query<{ activity_id: string; title: string; batch_id: string; start_at: Date; duration_min: number; zoom_meeting_id: string; zoom_account_id: string | null }>(
      `SELECT l.activity_id, a.title, s.batch_id, l.start_at, l.duration_min, l.zoom_meeting_id, l.zoom_account_id FROM live_classes l
         JOIN activities a ON a.id = l.activity_id AND a.visible AND NOT a.archived
         JOIN sections x ON x.id = a.section_id AND NOT x.archived JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
        WHERE now() BETWEEN l.start_at - make_interval(mins => l.lead_min) AND l.start_at + interval '45 minutes'
          AND NOT EXISTS (SELECT 1 FROM push_sent p WHERE p.key = 'live-' || l.activity_id)
        LIMIT 20`
    );
    for (const c of waiting) {
      if ((await classStatus(c.start_at, c.duration_min, c.zoom_meeting_id, c.zoom_account_id === null ? null : Number(c.zoom_account_id))) !== 'live') continue;
      const ids = (await query<{ user_id: string }>(STUDENTS_OF, [c.batch_id])).map((r) => Number(r.user_id));
      // Someone already in the class is not called to it.
      const inside = new Set(await inClass(c.activity_id));
      await query('INSERT INTO push_sent (user_id, key) SELECT u, $2 FROM unnest($1::bigint[]) AS u ON CONFLICT DO NOTHING', [ids.filter((u) => inside.has(u)), `live-${c.activity_id}`]);
      // Same tag as "starting soon", so on the phone it takes that one's place.
      await notifyOnce(ids.filter((u) => !inside.has(u)), `live-${c.activity_id}`, { title: 'Your class is live now', body: `${c.title}. Tap to join.`, url: `/learn/${c.batch_id}/live/${c.activity_id}`, tag: `class-${c.activity_id}` });
    }
    // Not live yet: starting soon. Never after "live now", and never to someone who is already in.
    const classes = await query<{ activity_id: string; title: string; batch_id: string; start_at: Date; at: string }>(
      `SELECT l.activity_id, a.title, s.batch_id, l.start_at, floor(extract(epoch FROM l.start_at))::bigint AS at FROM live_classes l
         JOIN activities a ON a.id = l.activity_id AND a.visible AND NOT a.archived
         JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
        WHERE l.start_at BETWEEN now() - interval '5 minutes' AND now() + make_interval(mins => l.lead_min)
        LIMIT 50`
    );
    for (const c of classes) {
      const ids = (await query<{ user_id: string }>(STUDENTS_OF, [c.batch_id])).map((r) => Number(r.user_id));
      const told = new Set([...(await inClass(c.activity_id)), ...(await toldLive(c.activity_id))]);
      await notifyOnce(ids.filter((u) => !told.has(u)), `class-${c.activity_id}-${c.at}`, {
        title: 'Class starting soon',
        body: `${c.title} · ${formatClassTime(c.start_at)}. Tap to join.`,
        url: `/learn/${c.batch_id}/live/${c.activity_id}`,
        tag: `class-${c.activity_id}`,
      });
    }
    const exams = await query<{ activity_id: string; title: string; batch_id: string; closes_at: Date }>(
      `SELECT t.activity_id, a.title, s.batch_id, t.closes_at FROM exams t
         JOIN activities a ON a.id = t.activity_id AND a.visible AND NOT a.archived
         JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
        WHERE t.opens_at BETWEEN now() - interval '30 minutes' AND now() AND t.closes_at > now()
        LIMIT 50`
    );
    for (const x of exams) {
      const ids = (await query<{ user_id: string }>(STUDENTS_OF, [x.batch_id])).map((r) => Number(r.user_id));
      await notifyOnce(ids, `exam-${x.activity_id}`, {
        title: 'Exam is open',
        body: `${x.title} · closes ${formatClassTime(x.closes_at)}.`,
        url: `/learn/${x.batch_id}/exam/${x.activity_id}`,
      });
    }
  } catch (e) {
    console.error('sendDueReminders', e);
  }
  await sendDashboardReminders();
}

/**
 * An LoR viva, to its student: when the join opens (15 minutes before) and again at the viva time. Once per viva time, so
 * a viva that is moved is told again; someone signed out gets it when they sign in while the viva is still open. Not to a
 * student who has already pressed Join. The third one, "your teacher is waiting", comes from the staff's Start button.
 */
async function sendVivaReminders() {
  try {
    const list = await query<{ id: string; user_id: string; ref: string; course: string; viva_at: Date; at: string; now: boolean }>(
      `SELECT r.id, r.user_id, r.ref, c.title AS course, r.viva_at, floor(extract(epoch FROM r.viva_at))::bigint AS at, now() >= r.viva_at AS now
         FROM lor_requests r JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id
        WHERE r.status = 'viva' AND r.viva_missed_at IS NULL
          AND now() BETWEEN r.viva_at - interval '15 minutes' AND r.viva_at + make_interval(mins => COALESCE(r.viva_min, 15))
          -- Just set or moved: that was told a moment ago.
          AND (now() >= r.viva_at OR r.updated_at < now() - interval '2 minutes')
          AND NOT EXISTS (SELECT 1 FROM audit_log l WHERE l.entity = 'lor_request' AND l.entity_id = r.id AND l.user_id = r.user_id AND l.action = 'join_viva' AND l.at > r.viva_at - interval '20 minutes')
        LIMIT 50`
    );
    for (const r of list) {
      const msg = r.now
        ? { title: 'Your LoR viva is now', body: `${r.course}. Tap, then press Join viva.` }
        : { title: 'Your LoR viva is about to start', body: `${pkTime(new Date(r.viva_at).toISOString())} · ${r.course}. You can join now.` };
      await notifyOnce([Number(r.user_id)], `viva-${r.id}-${r.at}-${r.now ? 'now' : 'soon'}`, { ...msg, url: `/dashboard/lor?id=${r.ref}`, tag: `viva-${r.id}` }, true);
    }
  } catch (e) {
    console.error('sendVivaReminders', e);
  }
}

/** Pakistan hour (0-23) and date now. */
const pkNow = () => {
  const d = new Date(Date.now() + 5 * 3600_000);
  return { hour: d.getUTCHours(), date: d.toISOString().slice(0, 10) };
};

type Due = PushMessage & { key: string };

/**
 * What this student's dashboard shows and no action has pushed already. Results, certificates, marked
 * answers and LoR decisions are pushed the moment they happen, so they are not repeated here.
 */
async function dueFor(userId: number, hour: number, date: string, forAll: Due[]): Promise<Due[]> {
  const all = await myBatches(userId);
  const open = all.filter((b) => b.enrollment === 'open' && b.status !== 'coming_soon').map((b) => Number(b.id));
  const day = hour >= 8 && hour < 22;
  // For every student: at once, except that the word of the day itself waits for the morning.
  const due: Due[] = forAll.filter((d) => day || !d.key.startsWith('open-day-'));
  // Class notices (new, time changed, cancelled, recorded only, a note): on their own day, as on the dashboard.
  // At once when just written; one kept for a later day goes out at 8 in the morning, not at midnight.
  const notices = open.length
    ? await query<{ id: string; body: string; kind: NoticeKind; course: string; batch_id: string }>(
        `SELECT n.id, n.body, n.kind, n.batch_id, c.title AS course
           FROM notices n JOIN batches b ON b.id = n.batch_id JOIN courses c ON c.id = b.course_id
          WHERE n.batch_id = ANY($1::bigint[]) AND NOT n.archived AND n.until > now()
            AND (COALESCE(n.at, n.created_at) AT TIME ZONE 'Asia/Karachi')::date = (now() AT TIME ZONE 'Asia/Karachi')::date
            AND ($2 OR n.created_at > now() - interval '20 minutes')
          ORDER BY n.created_at LIMIT 10`,
        [open, day]
      )
    : [];
  for (const n of notices) due.push({ key: `notice-${n.id}`, title: `${KIND_LABEL[n.kind]} · ${n.course}`, body: n.body, url: '/dashboard?view=reminders' });
  const lor = await lorNotes(userId);
  for (const n of lor.notes) {
    // The viva itself is told by sendVivaReminders, to the minute.
    if (day && n.title === 'Missed your LoR viva?') {
      due.push({ key: `${n.key}-missed`, title: n.title, body: n.text, url: '/dashboard/lor' });
    }
  }
  if (!day) return due;
  // New lessons not opened yet: one line per subject, again only when something newer is added.
  const fresh = open.length
    ? await query<{ batch_id: string; subject_id: string; subject: string; video: boolean; n: string; title: string; last: string }>(
        `SELECT s.batch_id, s.id AS subject_id, s.title AS subject, (a.kind IN ('video', 'audio')) AS video, count(*) AS n, max(a.title) AS title, max(a.id) AS last
           FROM activities a JOIN sections x ON x.id = a.section_id AND NOT x.archived JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
          WHERE s.batch_id = ANY($1::bigint[]) AND a.visible AND NOT a.archived AND a.kind NOT IN ('live', 'exam')
            AND a.created_at > now() - interval '3 days' AND a.created_at < now() - interval '5 minutes'
            AND NOT EXISTS (SELECT 1 FROM watch_progress w WHERE w.activity_id = a.id AND w.user_id = $2 AND (w.completed OR w.seconds_watched > 60))
            AND NOT EXISTS (SELECT 1 FROM file_views f WHERE f.activity_id = a.id AND f.user_id = $2)
          GROUP BY s.batch_id, s.id, s.title, 4 ORDER BY max(a.created_at) DESC LIMIT 6`,
        [open, userId]
      )
    : [];
  for (const f of fresh) {
    const n = Number(f.n), what = f.video ? 'recording' : 'file';
    due.push({ key: `new-${f.subject_id}-${f.video ? 'v' : 'f'}-${f.last}`, title: `${n} new ${what}${n === 1 ? '' : 's'}`, body: n === 1 ? `${f.title} · ${f.subject}` : f.subject, url: `/learn/${f.batch_id}?subject=${f.subject_id}&tab=${f.video ? 'recordings' : 'files'}`, tag: `new-${f.subject_id}-${f.video ? 'v' : 'f'}` });
  }
  // Fees: once when the invoice is there, once more when it is late.
  for (const i of (await listInvoices({ userId })).filter((x) => x.status !== 'paid' && x.status !== 'cancelled' && x.amount > x.paid).slice(0, 3)) {
    const late = i.due !== null && i.due < date;
    due.push({ key: `fee-${i.id}-${late ? 'late' : 'due'}`, title: late ? 'Payment is late' : 'Payment due', body: `${i.title} · ${money(i.amount - i.paid, i.currency)}`, url: `/dashboard/invoices/${i.id}` });
  }
  const answers = await query<{ id: string; subject: string; at: string }>(
    `SELECT id, subject, floor(extract(epoch FROM last_at))::bigint AS at FROM tickets
      WHERE user_id = $1 AND status = 'open' AND last_by IS NOT NULL AND last_by <> $1 AND last_at > now() - interval '7 days' ORDER BY last_at DESC LIMIT 3`,
    [userId]
  );
  for (const t of answers) due.push({ key: `ticket-${t.id}-${t.at}`, title: 'The office answered you', body: t.subject, url: `/dashboard/support/${t.id}` });
  for (const e of await examsToTake(userId, open)) {
    if (!e.open) due.push({ key: `examsoon-${e.id}`, title: `Exam opens ${pkTime(e.opensAt)}`, body: `${e.title} · ${e.subject}`, url: `/learn/${e.batchId}/exam/${e.id}` });
  }
  // Flashcards: once a day, in the afternoon.
  if (hour >= 16) {
    const decks = await cardsToReview(userId, open);
    const count = decks.reduce((n, d) => n + Number(d.count), 0);
    if (count) due.push({ key: `cards-${date}`, title: `${count} flashcard${count === 1 ? '' : 's'} to review`, body: decks.map((d) => d.subject).join(', '), url: '/dashboard?view=reminders' });
  }
  for (const b of all) {
    if (b.enrollment === 'expired' && b.ask !== 'pending') {
      due.push({ key: `ended-${b.id}`, title: 'Course access ended', body: `${b.course} · ${b.title}. You can ask for more time.`, url: '/dashboard?view=courses#expired' });
    } else if (b.enrollment === 'open' && b.end_date && b.end_date >= date && b.end_date <= new Date(Date.now() + 5 * 3600_000 + 14 * 86400_000).toISOString().slice(0, 10) && !lor.batches.includes(Number(b.id))) {
      due.push({ key: `finish-${b.id}`, title: 'Your course is finishing', body: `Need a Letter of Recommendation for ${b.course}? Ask for it in the app.`, url: `/dashboard/lor?batch=${b.id}` });
    }
  }
  return due;
}

/**
 * Sends each student's dashboard reminders to their phone, each once. Only students with a device that has
 * notifications on; every 2 minutes; at most about 8 seconds a round (the rest next round).
 */
async function sendDashboardReminders() {
  const started = Date.now();
  if (g.__pushNotesAt && started - g.__pushNotesAt < 110_000) return;
  g.__pushNotesAt = started;
  try {
    const { hour, date } = pkNow();
    const forAll = await openDue();
    const users = (
      await query<{ user_id: string }>(
        `SELECT p.user_id FROM push_subscriptions p JOIN users u ON u.id = p.user_id AND u.role = 'student' AND u.active
          WHERE ${DEVICE_ON} GROUP BY p.user_id ORDER BY random() LIMIT 2000`
      )
    ).map((r) => Number(r.user_id));
    for (let i = 0; i < users.length && Date.now() - started < 8000; i += 5) {
      await Promise.all(
        users.slice(i, i + 5).map(async (id) => {
          try {
            const due = await dueFor(id, hour, date, forAll);
            if (!due.length) return;
            const fresh = new Set(
              (
                await query<{ key: string }>(
                  'INSERT INTO push_sent (user_id, key) SELECT $1, k FROM unnest($2::text[]) AS k ON CONFLICT DO NOTHING RETURNING key',
                  [id, due.map((d) => d.key)]
                )
              ).map((r) => r.key)
            );
            const send = due.filter((d) => fresh.has(d.key));
            // Many at once (a new phone): the first two, then one line for the rest, not a flood.
            const each = send.length > 3 ? send.slice(0, 2) : send;
            for (const d of each) await notify([id], { ...d, tag: d.tag ?? d.key });
            const more = send.length - each.length;
            if (more > 0) await notify([id], { title: `${more} more reminders`, body: 'Open the app to see them all.', url: '/dashboard?view=reminders', tag: 'more' });
          } catch (e) {
            console.error('dashboard reminders', e);
          }
        })
      );
    }
  } catch (e) {
    console.error('sendDashboardReminders', e);
  }
}
