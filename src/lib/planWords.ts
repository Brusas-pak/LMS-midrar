/**
 * Words that change a proposal still waiting for "yes" (WhatsApp), before anything is made. Pure functions.
 *   "line 3 9 baje kar do" / "Hadith-I wali 9 baje kar do" / "Arabic wali rehne do" / "line 2 batch 27 mein"
 */
import { newWhen, norm, parseCommand, pickClasses, retitle } from './agentCommands';
import type { PlanRow } from './scheduleCore';
import { semesterIn } from './scheduleParse';

export type PlanChange = { rows: PlanRow[] } | { batch: { lines: number[]; no: number; semester: number | null } } | { ask: string } | null;

const DROP = /\b(?:rehne|rehnay|chhor|chor|skip|mat|nahi|nhi|cancel|hata\w*|nikal\w*|remove)\b/;

export function changePlan(text: string, rows: PlanRow[], today: string): PlanChange {
  if (/\bzoom\b/i.test(text)) return null; // Zoom accounts have their own words
  let t = norm(text);
  let lines: number[] = [];
  const m = /\b(?:lines?|number|no)\s+((?:\d{1,2}\s*(?:aur|or|and)?\s*)+?)(?=\s*\b(?:ko|ka|ki|ke|wal[aei]|batch|sem|time|\d{1,2}\s*(?::|baje|bje|am|pm)|[a-z])|$)/.exec(t) ?? /^((?:\d{1,2}\s*(?:aur|or|and)?\s*)+)(?:ko|ka|ki|ke|wal[aei])\b/.exec(t);
  if (m) {
    lines = [...m[1].matchAll(/\d{1,2}/g)].map((x) => Number(x[0]));
    if (lines.some((n) => !rows[n - 1])) return { ask: `Line ${lines.find((n) => !rows[n - 1])} is list mein nahi hai.` };
    t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();
  }
  const makes = (r: PlanRow) => r.action === 'create';
  const items = rows.map((r, i) => ({ id: i + 1, when: r.when, text: `${r.topic} ${r.heading} ${r.batchLabel}`, r })).filter((x) => makes(x.r) && x.when);

  const b = /\bbatch\s*(\d{1,3})\s+(?:mein|men|me|mn|main|in|par|pe|ka|ki|kar|karo|kr)\b|\bbatch\s*(\d{1,3})$/.exec(t);
  if (b && !/\bwal[aei]\b/.test(t)) {
    const rest = t.replace(b[0], ' ');
    if (!lines.length) {
      const c = parseCommand(`${rest} cancel`);
      const pick = c && c.names.length ? pickClasses({ ...c, batchNo: null, semester: null }, items, today, null, []) : null;
      if (!pick?.ok) return null;
      if (pick.unsure) return { ask: 'Kaun si class? Line number likhen, maslan *line 2 batch 27 mein*.' };
      lines = pick.hits.map((h) => h.id);
    }
    return { batch: { lines, no: Number(b[1] ?? b[2]), semester: semesterIn(rest) } };
  }

  const drop = DROP.test(t) && !/\d\s*(?:baje|bje|am|pm)\s+(?:kar|kr|rakh)/.test(t);
  const c = parseCommand(drop && !parseCommand(t) ? `${t.replace(DROP, ' ')} cancel` : lines.length && /\d/.test(t) ? `${t} kar do` : t);
  if (!c) return null;
  let hits = lines;
  if (!hits.length) {
    if (!c.names.length && c.targetTime === null && c.semester === null && c.batchNo === null && !c.all) return null;
    const pick = c.all && !c.names.length && c.targetTime === null && c.semester === null && c.batchNo === null ? { ok: true as const, hits: items, unsure: false } : pickClasses(c, items, today, null, []);
    if (!pick.ok) return null; // not about this list: maybe a class that exists
    if (pick.unsure) return { ask: `${pick.hits.map((h) => `${h.id}. ${rows[h.id - 1].topic}`).join('\n')}\n\nIn mein se kaun si? Line number likhen, maslan *line ${pick.hits[0].id} 9 baje kar do*, ya *dono* likh kar dobara bhejen.` };
    hits = pick.hits.map((h) => h.id);
  }
  const next = rows.map((r) => ({ ...r }));
  for (const n of hits) {
    const r = next[n - 1];
    if (c.verb === 'cancel') r.on = false;
    else {
      const when = r.when ? newWhen(c, r.when, today) : null;
      if (!when) return { ask: 'Naya time batayen, maslan *line 2 9 baje kar do*.' };
      Object.assign(r, { when, title: retitle(r.title, when), on: r.batchId !== null && (r.action !== 'create' || r.subjectId !== null), note: r.batchId && r.subjectId ? '' : r.note });
    }
  }
  return { rows: next };
}

const DAYS = ['sunday|itwar|itwaar', 'monday|peer|pir', 'tuesday|mangal', 'wednesday|budh', 'thursday|jumerat|jumeraat', 'friday|juma|jumma', 'saturday|hafta'];
const ONLY = /^(?:aaj|aj|today|kal|kl|tomorrow|parson|parso|agle|agla|next|din|day|ka|ki|ke|ko|kay|mera|meri|timetable|time|table|schedule|classes|class|ka?r|karo|kardo|do|den|dein|banao|bana|bananay|banani|batao|bata|bataen|suggest|propose|bhejo|bhej|dikhao|dikha|kya|kia|hai|he|hain|hen|please|plz|se|hisab|mutabiq|sunday|itwar|itwaar|monday|peer|pir|tuesday|mangal|wednesday|budh|thursday|jumerat|jumeraat|friday|juma|jumma|saturday|hafta)$/;

/** "kal ka schedule", "timetable", "Friday ki classes banao": the day asked for, or null when it is something else. */
export function dayAsked(text: string, today: string): string | null {
  const t = norm(text);
  if (!t || t.length > 80 || !/\b(?:time\s?table|schedule|classes)\b/.test(t) || !t.split(' ').every((w) => ONLY.test(w))) return null;
  const plus = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  if (/\b(?:aaj|aj|today)\b/.test(t)) return today;
  if (/\bparson?\b/.test(t)) return plus(2);
  const wd = DAYS.findIndex((d) => new RegExp(`\\b(?:${d})\\b`).test(t));
  if (wd >= 0) return plus((wd - new Date(`${today}T00:00:00Z`).getUTCDay() + 7) % 7 || 7);
  return plus(1);
}
