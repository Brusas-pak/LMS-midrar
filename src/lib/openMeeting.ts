/**
 * Reads a Zoom invitation the office passes on (an orientation, open to every student) into plain data.
 * Pure functions: used by the WhatsApp assistant, the schedule page and the server's own check when it saves.
 */
import { dateIn, plain, timeIn } from './scheduleParse';

export type OpenInvite = { title: string; when: string; link: string; orientation: boolean; zoneOk: boolean };

const LINK = /https:\/\/(?:[a-z0-9-]+\.)*zoom\.us\/j\/\d{9,12}(?:\?[^\s<>*"']*)?/gi;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export const ORIENTATION = /\borientation\b/i;

/**
 * A Zoom join link made again from its safe parts only: https, a zoom.us host, the meeting number and its passcode.
 * Anything else gives null, so no other address can ever reach the students as "Join on Zoom".
 */
export function zoomLink(raw: string): { link: string; meeting: string } | null {
  let u: URL;
  try {
    u = new URL(String(raw ?? '').trim());
  } catch {
    return null;
  }
  const id = /^\/j\/(\d{9,12})\/?$/.exec(u.pathname)?.[1];
  if (u.protocol !== 'https:' || u.port || u.username || !/^([a-z0-9-]+\.)*zoom\.us$/.test(u.hostname) || !id) return null;
  const pwd = u.searchParams.get('pwd') ?? '';
  if (pwd && !/^[A-Za-z0-9._-]{1,120}$/.test(pwd)) return null;
  return { link: `https://${u.hostname}/j/${id}${pwd ? `?pwd=${pwd}` : ''}`, meeting: id };
}

/** "Dec 28, 2026" as Zoom writes it, or "28-Dec-26" as the office does. */
function day(s: string): string {
  for (const m of s.matchAll(/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/g)) {
    const mon = MONTHS.indexOf(m[1].toLowerCase()) + 1;
    const d = Number(m[2]);
    if (mon && d >= 1 && d <= 31) return `${m[3]}-${String(mon).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return dateIn(s);
}

function clock(s: string): string {
  const t = timeIn(s);
  if (t) return t;
  const m = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(s);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
}

/** One message: null when it is not an invitation to a Zoom meeting for everyone. */
export function parseInvite(raw: string): OpenInvite | null {
  const found = (String(raw ?? '').match(LINK) ?? []).map(zoomLink).find((x) => x !== null);
  if (!found) return null;
  const text = plain(raw);
  const orientation = ORIENTATION.test(text);
  // A class notification may carry a link too: that one belongs to its own batch.
  if (!orientation && (/class\s+notification|time\s*table/i.test(text) || !/zoom\s+meeting|midrar|مدرار/i.test(text))) return null;
  const line = (name: string) => new RegExp(`^${name}\\s*:\\s*(.+)$`, 'im').exec(text)?.[1].trim() ?? '';
  const timeLine = line('time');
  const date = day(`${line('date')} ${timeLine}`) || day(text);
  const time = clock(timeLine) || timeIn(text);
  // Zoom writes the zone after the time ("Islamabad, Karachi, Tashkent"). Another zone must not be read as ours.
  const zone = /[ap]\.?m\.?\s+(.*)$/i.exec(timeLine)?.[1] ?? '';
  const zoneOk = !/[a-z]{3}/i.test(zone) || /islamabad|karachi|tashkent|pakistan|\bpkt\b/i.test(zone);
  const title = (line('topic') || text.split('\n').find((l) => ORIENTATION.test(l) && l.length <= 120) || (orientation ? 'Orientation' : 'Al Midrar session')).replace(/\s+/g, ' ').slice(0, 120);
  return { title, when: date && time ? `${date}T${time}` : '', link: found.link, orientation, zoneOk };
}

/** Takes the invitations out of a text that may hold other messages too. */
export function splitInvites(raw: string): { invites: OpenInvite[]; rest: string } {
  const src = String(raw ?? '').slice(0, 40_000).replace(/\r\n?/g, '\n');
  const parts = src.split(/(?=^[^\n]*\binviting you to a scheduled\b)|(?=^[\s*_]*(?:السّلام|السلام|assalam))/im);
  const invites: OpenInvite[] = [];
  const rest: string[] = [];
  let greeting = '';
  for (const p of parts) {
    const one = parseInvite(greeting + p);
    if (one) {
      if (!invites.some((i) => i.link === one.link)) invites.push(one);
      greeting = '';
    } else {
      if (greeting) rest.push(greeting);
      // A greeting on its own, right above the invitation, belongs to it.
      greeting = p.trim().split('\n').length <= 2 ? p : '';
      if (!greeting) rest.push(p);
    }
  }
  if (greeting) rest.push(greeting);
  return { invites, rest: invites.length ? rest.filter((p) => p.trim().split('\n').length > 2).join('') : src };
}
