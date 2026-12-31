/**
 * An occasion: for a few days something light falls over the page when the LMS opens, with a small note (Ramadan, Eid,
 * a new course). Only what the office made and switched on is ever shown. Pure: the form, the page and the server share it.
 */
export const EFFECTS = [
  { id: 'petals', label: 'Flower petals' },
  { id: 'leaves', label: 'Leaves of our logo' },
  { id: 'moon', label: 'Crescents and stars' },
  { id: 'lanterns', label: 'Lanterns' },
  { id: 'confetti', label: 'Confetti' },
  { id: 'none', label: 'Only the note' },
] as const;
export type Effect = (typeof EFFECTS)[number]['id'];
export type OccasionInput = { title: string; note: string; effect: Effect; link: string; button: string; starts: string; ends: string };
export type OccasionShown = Omit<OccasionInput, 'starts' | 'ends'> & { id: number };

/** Longer than this it is no longer something special. */
export const MAX_DAYS = 45;

const line = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
const day = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

/** A page of our own ("/courses/43") or a full https address; anything else (javascript:, //host) is refused. */
export function goodLink(v: string) {
  if (/^\/(?![/\\])[^\s\\]*$/.test(v)) return true;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** Only known fields as plain text, or the reason they cannot be saved. */
export function cleanOccasion(raw: unknown): { ok: true; value: OccasionInput } | { ok: false; error: string } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const v = { title: line(r.title), note: line(r.note), effect: String(r.effect) as Effect, link: String(r.link ?? '').trim(), button: line(r.button), starts: String(r.starts ?? ''), ends: String(r.ends ?? '') };
  const no = (error: string) => ({ ok: false as const, error });
  if (v.title.length < 2 || v.title.length > 60) return no('Write a title (up to 60 characters).');
  if (v.note.length > 240) return no('The note is too long (up to 240 characters).');
  if (!EFFECTS.some((e) => e.id === v.effect)) return no('Choose what falls over the page.');
  if (v.button.length > 30) return no('The words on the button are too long (up to 30 characters).');
  if (v.link && (v.link.length > 300 || !goodLink(v.link))) return no('The link must start with / (a page of this site) or https://');
  if (v.button && !v.link) return no('Write where the button leads, or leave its words empty.');
  if (!day(v.starts) || !day(v.ends)) return no('Choose the first and the last day.');
  const days = (Date.parse(v.ends) - Date.parse(v.starts)) / 86400_000 + 1;
  if (days < 1) return no('The last day is before the first day.');
  if (days > MAX_DAYS) return no(`An occasion can run for ${MAX_DAYS} days at most.`);
  return { ok: true, value: v };
}
