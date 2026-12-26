/**
 * Short, organised reminders for students, made from a schedule line (not the office's whole message).
 * Pure functions: used by the server when it saves a notice and by the schedule page to preview it.
 */
export type NoticeKind = 'new' | 'moved' | 'postponed' | 'cancelled' | 'not_live' | 'note';

/** "19:30" -> "7:30 PM" */
export function time12(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-21T19:30" (Pakistan time) -> "7:30 PM" today, else "Mon 21 Dec, 7:30 PM". */
export function whenText(when: string, today: string) {
  const [date, hhmm] = when.split('T');
  if (!date || !hhmm) return '';
  if (date === today) return time12(hhmm);
  const [y, m, d] = date.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
  return `${wd} ${d} ${MON[m - 1]}, ${time12(hhmm)}`;
}

/** The office's note without greetings, sign-offs and the course header, cut short. */
export function shortNote(text: string, max = 300) {
  const lines = String(text ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/السلام|السّلام|assalam|^(regards|best regards|jazak|team al midrar|al midrar)/i.test(l) && !/^\(\s*sem/i.test(l));
  // Drop the course line when the note has more after it.
  const body = lines.length > 1 && !/[.!?]$/.test(lines[0]) && lines[0].length < 60 ? lines.slice(1) : lines;
  const out = body.join(' ').replace(/^kindly note\s*[:,-]?\s*/i, '').replace(/\s+/g, ' ').trim();
  return out.length > max ? `${out.slice(0, max - 1).trimEnd()}…` : out;
}

/** Why a class is off, as the admin types it. A whole WhatsApp message may be pasted: greetings, headings and the sign-off are left out. */
export function offNote(text: string, max = 600) {
  const plain = String(text ?? '').replace(/[*_~]/g, '');
  const lines = plain.split(/^\s*(?:best\s+|kind\s+)?regards\b/im)[0].split('\n').map((l) => l.trim()).filter(Boolean);
  const at = lines.findIndex((l) => /^kindly note\b/i.test(l));
  const body = (at >= 0 ? lines.slice(at) : lines)
    .filter((l) => !/السلام|السّلام|جزا|^assalam|^jazak/i.test(l) && !/^we appreciate your understanding\W*$/i.test(l))
    .join(' ')
    .replace(/^kindly note\s*[:,-]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return body.length > max ? `${body.slice(0, max - 1).trimEnd()}…` : body;
}

/** How a class is taken off its time: dropped this week, held at a known new time, or held later at a time not known yet. */
export type OffHow = 'cancelled' | 'postponed' | 'undecided';

/** What the students read when a class is taken off. `old` and `when`: "2026-12-26T20:30", Pakistan time. */
export function offText(how: OffHow, subject: string, old: string, when: string, today: string, note: string) {
  const was = old.slice(0, 10) === today ? `today, ${whenText(old, today)}` : whenText(old, today);
  const line =
    how === 'cancelled' ? `This week's ${subject} class (${was}) is cancelled.`
    : how === 'postponed' ? `${subject} class is postponed to ${when.slice(0, 10) === today ? `today, ${whenText(when, today)}` : whenText(when, today)}.`
    : `${subject} class (${was}) is postponed. The new day and time will be shared soon.`;
  const more = offNote(note);
  // The office's own message already says it: not said twice.
  if (how === 'cancelled' && /cancel/i.test(more) && more.toLowerCase().includes(subject.toLowerCase())) return more;
  return more ? `${line} ${more}` : line;
}

/** The reminder text for one schedule line. */
export function noticeFor(kind: NoticeKind, subject: string, when: string, today: string, note = '') {
  const s = subject || 'Your';
  const w = when ? whenText(when, today) : '';
  switch (kind) {
    case 'new':
      return w ? `${s} class at ${w}. Join from the portal.` : `${s} class scheduled. Join from the portal.`;
    case 'moved':
      return w ? `${s} class moved to ${w}.` : `${s} class time changed.`;
    case 'postponed':
      return w ? `${s} class is postponed to ${w}.` : `${s} class is postponed. The new time will be shared soon.`;
    case 'cancelled':
      return w && when.slice(0, 10) !== today ? `${s} class on ${w} is cancelled.` : `${s} class today is cancelled.`;
    case 'not_live':
      return `${s} class ${w && when.slice(0, 10) !== today ? `on ${w}` : 'today'} will not be live. The recording will be shared on the portal.`;
    default:
      return shortNote(note) || 'A note from the office.';
  }
}

export const KIND_LABEL: Record<NoticeKind, string> = {
  new: 'New class',
  moved: 'Time changed',
  postponed: 'Postponed',
  cancelled: 'Cancelled',
  not_live: 'Recorded today',
  note: 'Notice',
};
