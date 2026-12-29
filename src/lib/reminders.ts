import 'server-only';
import { cache } from 'react';
import { createHash } from 'node:crypto';
import { myBatches } from '@/lib/access';
import { query } from '@/lib/db';
import { cardsToReview } from '@/lib/flashcards';
import { listInvoices, money } from '@/lib/invoices';
import { classStatus, opensAt } from '@/lib/live';
import { openItems, type OpenItem } from '@/lib/announcements';
import { LIVE_TODAY } from '@/lib/liveToday';
import { examsToTake, lorNotes, markedExams, newResults, pkTime } from '@/lib/studentNotes';

/** What a reminder is about; the panel shows them in this order. */
export type Cat = 'class' | 'change' | 'exam' | 'new' | 'study' | 'result' | 'letter' | 'access' | 'fees' | 'help';
export type Note = { key: string; cat: Cat; title: string; text: string; href: string; cta: string; batchId: number | null; /** Changes when something newer is behind the same words (a second answer, another recording). */ ver?: string };
/** `unread`: not yet shown on the Reminders page. `mark` is what is remembered when it has been. */
type Seen = { mark: string; unread: boolean };
export type Ev = { id: string; title: string; batch_id: string; batch: string; start_at: string; opens_at: string; duration_min: number; status: 'live' | 'waiting' | 'upcoming' | 'ended' } & Partial<Seen>;
/** `open`: for every student, whatever their course (lib/announcements). */
export type StudentReminders = { open: (OpenItem & Partial<Seen>)[]; live: Ev[]; upcoming: Ev[]; past: Ev[]; notes: (Note & Partial<Seen>)[] };

const markOf = (...parts: string[]) => createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 16);

/** A day in Pakistan time as YYYY-MM-DD, `days` from today. */
const pkDay = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date(Date.now() + days * 86400000));

/**
 * Everything one student should hear about, from their own rows only (the id comes from the session).
 * Cached for the request, so the page and its side panel ask the database once.
 */
export const studentReminders = cache(async (userId: number): Promise<StudentReminders> => {
  const all = await myBatches(userId);
  const openIds = all.filter((b) => b.enrollment === 'open' && b.status !== 'coming_soon').map((b) => Number(b.id));
  const today = pkDay(0);
  // Ending within 2 weeks, or ended in the last 60 days (by the batch's end date or the student's access).
  const ending = all.filter((b) => {
    const end = b.end_date ?? (b.expires_at ? new Intl.DateTimeFormat('en-CA').format(new Date(b.expires_at)) : null);
    return b.enrollment !== 'blocked' && end !== null && end >= pkDay(-60) && end <= pkDay(14);
  });

  const [certs, posted, exams, results, marked, lor, decks, fresh, invoices, tickets, classes, updates, open] = await Promise.all([
    query<{ id: string; title: string; batch_id: string | null }>(
      `SELECT c.id, t.title, c.batch_id FROM certificates c JOIN certificate_templates t ON t.id = c.template_id
        WHERE c.user_id = $1 AND NOT c.revoked AND c.issued_on >= CURRENT_DATE - 30 ORDER BY c.id DESC LIMIT 3`,
      [userId]
    ),
    query<{ id: string; title: string; batch_id: string | null }>(
      `SELECT r.id, t.title, c.batch_id FROM certificate_requests r JOIN certificates c ON c.id = r.certificate_id JOIN certificate_templates t ON t.id = c.template_id
        WHERE r.user_id = $1 AND r.status = 'posted' AND r.updated_at > now() - interval '30 days' ORDER BY r.id DESC LIMIT 2`,
      [userId]
    ),
    examsToTake(userId, openIds),
    newResults(userId),
    markedExams(userId),
    lorNotes(userId),
    cardsToReview(userId, openIds),
    // Added in the last 3 days and not opened yet, one line per subject and kind.
    openIds.length
      ? query<{ batch_id: string; subject_id: string; subject: string; video: boolean; n: string; title: string; last: string }>(
          `SELECT s.batch_id, s.id AS subject_id, s.title AS subject, (a.kind IN ('video', 'audio')) AS video, count(*) AS n, max(a.title) AS title, max(a.id) AS last
             FROM activities a JOIN sections x ON x.id = a.section_id AND NOT x.archived JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
            WHERE s.batch_id = ANY($1::bigint[]) AND a.visible AND NOT a.archived AND a.kind NOT IN ('live', 'exam') AND a.created_at > now() - interval '3 days'
              AND NOT EXISTS (SELECT 1 FROM watch_progress w WHERE w.activity_id = a.id AND w.user_id = $2 AND (w.completed OR w.seconds_watched > 60))
              AND NOT EXISTS (SELECT 1 FROM file_views f WHERE f.activity_id = a.id AND f.user_id = $2)
            GROUP BY s.batch_id, s.id, s.title, 4 ORDER BY max(a.created_at) DESC LIMIT 6`,
          [openIds, userId]
        )
      : [],
    listInvoices({ userId }),
    query<{ id: string; subject: string; at: string }>(
      `SELECT id, subject, floor(extract(epoch FROM last_at))::bigint AS at FROM tickets WHERE user_id = $1 AND status = 'open' AND last_by IS NOT NULL AND last_by <> $1 AND last_at > now() - interval '7 days' ORDER BY last_at DESC LIMIT 3`,
      [userId]
    ),
    // Live classes in open courses, today only (Pakistan time).
    openIds.length
      ? query<{ id: string; title: string; batch_id: string; batch: string; start_at: Date | string; duration_min: number; zoom_meeting_id: string; zoom_account_id: string | null; lead_min: number | null }>(
          `SELECT a.id, a.title, s.batch_id, b.title AS batch, l.start_at, l.duration_min, l.lead_min, l.zoom_meeting_id, l.zoom_account_id
             FROM live_classes l
             JOIN activities a ON a.id = l.activity_id AND NOT a.archived AND a.visible
             JOIN sections x ON x.id = a.section_id AND NOT x.archived
             JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
             JOIN batches b ON b.id = s.batch_id
            WHERE s.batch_id = ANY($1::bigint[]) AND ${LIVE_TODAY}
            ORDER BY l.start_at LIMIT 30`,
          [openIds]
        )
      : [],
    // What the office changed in the last 3 days (lib/studentUpdates), the newest about each thing.
    query<{ id: string; about: string; cat: Cat; title: string; body: string; url: string; batch_id: string | null }>(
      `SELECT * FROM (SELECT DISTINCT ON (about) id, about, cat, title, body, url, batch_id FROM student_updates
         WHERE user_id = $1 AND created_at > now() - interval '3 days' ORDER BY about, id DESC) x ORDER BY id DESC LIMIT 8`,
      [userId]
    ),
    openItems(),
  ]);

  const id = (v: string | null) => (v === null ? null : Number(v));
  const notes: Note[] = [
    // A ticket answered since, or a copy posted since, has its own line below; the older word about it goes.
    ...updates.filter((u) => !tickets.some((t) => u.about === `ticket-${t.id}`) && !posted.some((p) => u.about === `post-${p.id}`)).map((u): Note => ({ key: `u${u.id}`, cat: u.cat === 'class' ? 'change' : u.cat, batchId: id(u.batch_id), title: u.title, text: u.body, href: u.url, cta: 'See details' })),
    ...exams.map((e): Note => ({
      key: `e${e.id}`, cat: 'exam', batchId: e.batchId, title: e.open ? `Exam open · closes ${pkTime(e.closesAt)}` : `Exam opens ${pkTime(e.opensAt)}`,
      text: `${e.title} · ${e.subject}`, href: `/learn/${e.batchId}/exam/${e.id}`, cta: e.open ? 'Start the exam' : 'See details',
    })),
    ...marked.map((m): Note => ({ key: `m${m.activity_id}`, cat: 'exam', batchId: Number(m.batch_id), title: 'Your written answers are marked', text: `${m.title} · ${m.score}/${m.total}`, ...(openIds.includes(Number(m.batch_id)) ? { href: `/learn/${m.batch_id}/exam/${m.activity_id}`, cta: 'See your marks' } : { href: '/dashboard', cta: 'My courses' }) })),
    ...fresh.map((f): Note => {
      const n = Number(f.n), what = f.video ? 'recording' : 'file';
      return {
        key: `n${f.subject_id}${f.video}`, ver: String(f.last), cat: 'new', batchId: Number(f.batch_id), title: `${n} new ${what}${n === 1 ? '' : 's'}`, text: n === 1 ? `${f.title} · ${f.subject}` : f.subject,
        href: `/learn/${f.batch_id}?subject=${f.subject_id}&tab=${f.video ? 'recordings' : 'files'}`, cta: f.video ? 'Watch' : 'Open',
      };
    }),
    ...decks.map((d): Note => ({ key: `f${d.subjectId}`, cat: 'study', batchId: d.batchId, title: `${d.count} flashcard${d.count === 1 ? '' : 's'} to review`, text: d.subject, href: `/learn/${d.batchId}/cards?subject=${d.subjectId}`, cta: 'Study now' })),
    ...results.map((r): Note => ({ key: `r${r.batch_id}`, cat: 'result', batchId: Number(r.batch_id), title: 'Your result is out', text: `${r.course} · ${r.batch}`, href: `/learn/${r.batch_id}/result`, cta: 'See your result card' })),
    ...certs.map((c): Note => ({ key: `c${c.id}`, cat: 'result', batchId: id(c.batch_id), title: 'Your certificate is ready', text: c.title, href: '/dashboard/certificates', cta: 'Get your certificate' })),
    ...posted.map((r): Note => ({ key: `p${r.id}`, cat: 'result', batchId: id(r.batch_id), title: 'Printed copy posted', text: r.title, href: '/dashboard/certificates', cta: 'See the tracking number' })),
    ...lor.notes.map((n): Note => ({ key: n.key, cat: 'letter', batchId: n.batchId, title: n.title, text: n.text, href: '/dashboard/lor', cta: n.cta })),
    ...ending.filter((b) => !lor.batches.includes(Number(b.id))).slice(0, 2).map((b): Note => ({
      key: `l${b.id}`, cat: 'letter', batchId: Number(b.id), title: (b.end_date ?? '') >= today ? 'Your course is finishing' : 'Course finished',
      text: `Need a Letter of Recommendation for ${b.course}? Ask for it here.`, href: `/dashboard/lor?batch=${b.id}`, cta: 'Ask for an LoR',
    })),
    ...all.filter((b) => b.enrollment === 'expired' && b.ask !== 'pending').map((b): Note => ({ key: `x${b.id}`, cat: 'access', batchId: Number(b.id), title: 'Course access ended', text: `${b.course} · ${b.title}`, href: '/dashboard?view=courses#expired', cta: 'Ask for more time' })),
    ...invoices.filter((i) => i.status !== 'paid' && i.status !== 'cancelled' && i.amount > i.paid).slice(0, 3).map((i): Note => ({
      key: `i${i.id}`, cat: 'fees', batchId: null, title: i.due !== null && i.due < today ? 'Payment is late' : 'Payment due', text: `${i.title} · ${money(i.amount - i.paid, i.currency)}`, href: `/dashboard/invoices/${i.id}`, cta: 'See the invoice',
    })),
    ...tickets.map((t): Note => ({ key: `t${t.id}`, ver: String(t.at), cat: 'help', batchId: null, title: 'The office answered you', text: t.subject, href: `/dashboard/support/${t.id}`, cta: 'Read the answer' })),
  ];

  const evs = await Promise.all(
    classes.map(async (c): Promise<Ev> => ({
      id: c.id, title: c.title, batch_id: String(c.batch_id), batch: c.batch, start_at: new Date(c.start_at).toISOString(), opens_at: opensAt(c.start_at, Number(c.lead_min ?? 15)).toISOString(), duration_min: c.duration_min,
      status: await classStatus(c.start_at, c.duration_min, c.zoom_meeting_id, c.zoom_account_id === null ? null : Number(c.zoom_account_id), true),
    }))
  );
  // Flashcards change their number all day long, so they count as new once a day; anything else when its words change.
  const noteMark = (n: Note) => (n.cat === 'study' ? markOf(n.key, today) : n.ver ? markOf(n.key, n.ver) : markOf(n.key, n.title, n.text));
  const evMark = (c: Ev) => markOf('class', c.id, c.status);
  const openMark = (o: OpenItem) => markOf('open', String(o.id), o.start_at ?? '');
  const marks = [...notes.map(noteMark), ...evs.map(evMark), ...open.map(openMark)];
  const read = new Set(
    marks.length ? (await query<{ mark: string }>('SELECT mark FROM reminders_read WHERE user_id = $1 AND mark = ANY($2::text[])', [userId, marks])).map((r) => r.mark) : []
  );
  for (const c of evs) Object.assign(c, { mark: evMark(c), unread: !read.has(evMark(c)) });
  return {
    open: open.map((o) => ({ ...o, mark: openMark(o), unread: !read.has(openMark(o)) })),
    live: evs.filter((c) => c.status === 'live' || c.status === 'waiting'),
    upcoming: evs.filter((c) => c.status === 'upcoming'),
    past: evs.filter((c) => c.status === 'ended').reverse().slice(0, 5),
    notes: notes.map((n) => ({ ...n, mark: noteMark(n), unread: !read.has(noteMark(n)) })),
  };
});

/** How many things want the student's attention now (classes to join and notes). */
export const waitingCount = (r: StudentReminders) => r.open.length + r.live.length + r.notes.length;

/** The marks of those the student has not seen yet: the number on the bell. */
export const unreadMarks = (r: StudentReminders) => [...r.open, ...r.live, ...r.notes].filter((x) => x.unread && x.mark).map((x) => x.mark!);

/** Only what belongs to one course. */
export const forBatch = (r: StudentReminders, batchId: number): StudentReminders => {
  const mine = (e: Ev) => Number(e.batch_id) === batchId;
  return { open: [], live: r.live.filter(mine), upcoming: r.upcoming.filter(mine), past: r.past.filter(mine), notes: r.notes.filter((n) => n.batchId === batchId) };
};
