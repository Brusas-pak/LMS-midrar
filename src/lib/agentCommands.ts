/**
 * Short orders to the WhatsApp assistant in plain English or Roman Urdu, about classes that already exist:
 *
 *   "ye wala link delete kar do"            (as a reply to the assistant's message about that class)
 *   "Hadith ki 8 baje wali class cancel"     "kal wali Grammar class hata do"
 *   "Tafseer ka time saade 8 kar do"         "aaj wali class 30 min late kar do"
 *   "8 baje wali class kal 9 baje kar do"    "dono classes cancel, students ko mat batao"
 *
 * Pure functions (no database). They only make a proposal; the admin still replies "yes" and the server checks
 * every row again then.
 */
import { semesterIn, similarity, words as nameWords } from './scheduleParse';

export type Verb = 'cancel' | 'move';
export type TimeSaid = { hours: number[]; minute: number };
/** "26 Dec" (month-day) or a weekday (0 = Sunday). */
export type DateSaid = { md: string } | { weekday: number };
export type Command = {
  verb: Verb;
  // Which class
  targetDay: number | null; // days from today
  targetTime: TimeSaid | null;
  targetDate: DateSaid | null;
  semester: number | null; // "Semester-I", "Sem 2"
  levels: string[]; // "arabic i": the numbered subject, so Arabic-I is not Arabic-II
  batchNo: number | null;
  names: string[];
  pointsBack: boolean; // "ye wala", "abhi wali", "last"
  all: boolean; // "dono", "sab"
  // What to do
  newDay: number | null;
  newDate: DateSaid | null;
  newTime: TimeSaid | null;
  shiftMin: number | null;
  notify: boolean;
};

export function norm(s: string) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/\b([ap])\.\s?m\b\.?/g, '$1m')
    .replace(/\b(\d{1,2})\.(\d{2})(?=\s*(?:am|pm|baje|bje)\b)/g, '$1:$2')
    .replace(/[^a-z0-9:\u0600-\u06ff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CANCEL =
  /\b(delete|del|dlt|cancel|cancell?ed|cncl|remove|hata\s*do|hatado|hata\s*den|hata\s*dein|hatao|hata\s*dain|mita\s*do|mitado|mitao|khatam\s*kar\w*|khtm\s*kar\w*|band\s*kar\w*|nikal\s*do|nikalo|na(?:hi|hin|i)?\s*ho(?:gi|ga)|nhi\s*ho(?:gi|ga)|off\s*kar\w*|not\s*live|chhuti|chutti|leave)\b/;
const MOVE_WORD =
  /\b(kar|kr|karo|kro|kardo|krdo|karden|kardein|kar\s*den|kar\s*dein|shift|shifted|move|moved|change|changed|badal\w*|badlo|rakh\s*do|rakho|rakh\s*den|ho\s*gi|hogi|hoga|reschedule|rescheduled|postpone|postponed|time)\b/;
/** Words that surely ask for a change (not just "time" or "hogi", which any note can hold). */
const CHANGE = /\b(shift\w*|mov(?:e|ed|ing)|chang\w*|reschedul\w*|postpon\w*|badal\w*|badl\w*|instead|jagah|rakh\w*|kar\s*d\w+|kr\s*d\w+|kard\w+|krd\w+|karo|kro)\b/;

const ROLE_TARGET = /^\s*(?:wali|wala|wale|waly|walay|ki|ka|ke|ky|vali|vala)\b/;

/** All times written in the text, with where they are. "8 baje", "8:30", "saade 8", "raat 9", "9 pm". */
function times(t: string) {
  const out: { start: number; end: number; time: TimeSaid }[] = [];
  const add = (start: number, end: number, h: number, minute: number, ampm: string | null) => {
    if (h > 23 || minute > 59 || out.some((o) => start < o.end && o.start < end)) return;
    const before = t.slice(Math.max(0, start - 14), start);
    const after = t.slice(end, end + 10);
    let pm: boolean | null = null;
    if (ampm === 'am' || /\b(subah|morning)\s*$/.test(before) || /^\s*(subah|morning)/.test(after)) pm = false;
    if (ampm === 'pm' || /\b(dopahar|dopehar|sham|shaam|raat|rat|evening|night)\s*$/.test(before) || /^\s*(sham|shaam|raat|ko\s+raat)/.test(after)) pm = true;
    let hours: number[];
    if (h > 12) hours = [h];
    else if (pm === true) hours = [(h % 12) + 12];
    else if (pm === false) hours = [h % 12];
    else hours = [h % 12, (h % 12) + 12];
    out.push({ start, end, time: { hours, minute } });
  };
  const SUFFIX = '(am|pm|baje|bje|bajay|bajy|bajey|oclock|o clock)';
  for (const m of t.matchAll(new RegExp(`\\b(saade|sade|sarhe|sarhay|sawa|sava|paune|pone|pone)\\s+(\\d{1,2})(?:\\s*${SUFFIX})?\\b`, 'g'))) {
    const n = Number(m[2]);
    const [h, min] = /^(saade|sade|sarhe|sarhay)$/.test(m[1]) ? [n, 30] : /^(sawa|sava)$/.test(m[1]) ? [n, 15] : [n - 1, 45];
    add(m.index!, m.index! + m[0].length, h, min, m[3] === 'am' || m[3] === 'pm' ? m[3] : null);
  }
  for (const m of t.matchAll(new RegExp(`\\b(dhai|dhaai|dedh|derh)(?:\\s*${SUFFIX})?\\b`, 'g'))) {
    add(m.index!, m.index! + m[0].length, /^dh/.test(m[1]) ? 2 : 1, 30, m[2] === 'am' || m[2] === 'pm' ? m[2] : null);
  }
  for (const m of t.matchAll(new RegExp(`\\b(\\d{1,2})(?::(\\d{2}))?\\s*${SUFFIX}`, 'g'))) {
    add(m.index!, m.index! + m[0].length, Number(m[1]), m[2] ? Number(m[2]) : 0, m[3] === 'am' || m[3] === 'pm' ? m[3] : null);
  }
  for (const m of t.matchAll(/\b(\d{1,2}):(\d{2})\b/g)) add(m.index!, m.index! + m[0].length, Number(m[1]), Number(m[2]), null);
  // "time 9 kar do", "9 kar do", "9 pe kar do"
  for (const m of t.matchAll(/\btime\s+(?:ko\s+)?(\d{1,2})\b/g)) add(m.index! + m[0].length - m[1].length, m.index! + m[0].length, Number(m[1]), 0, null);
  for (const m of t.matchAll(/\b(\d{1,2})\s+(?:pe\s+|par\s+|tak\s+)?(?:kar|kr|kardo|krdo|karo|kro|rakh|rakho|shift|move)\b/g))
    add(m.index!, m.index! + m[1].length, Number(m[1]), 0, null);
  return out.sort((a, b) => a.start - b.start);
}

const DAY: [RegExp, number][] = [
  [/\b(aaj|aj|today)\b/g, 0],
  [/\b(kal|kl|tomorrow)\b/g, 1],
  [/\b(parson|parso|parsun|parsoon)\b/g, 2],
];

const MONTH3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEK: [string, number][] = [['sunday|itwar|itwaar', 0], ['monday|peer|pir', 1], ['tuesday|mangal', 2], ['wednesday|budh', 3], ['thursday|jumerat|jumeraat', 4], ['friday|juma|jumma', 5], ['saturday|hafta|hafte', 6]];
const DATE = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH3.join('|')})[a-z]*\\b`, 'g');

/** Dates and weekdays in the text: which one names the class, and which is the new day. */
function dates(t: string): { target: DateSaid | null; next: DateSaid | null } {
  const all: { start: number; end: number; said: DateSaid }[] = [];
  for (const m of t.matchAll(DATE)) {
    const d = Number(m[1]);
    if (d >= 1 && d <= 31) all.push({ start: m.index!, end: m.index! + m[0].length, said: { md: `${String(MONTH3.indexOf(m[2]) + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}` } });
  }
  if (!all.length) for (const [re, weekday] of WEEK) for (const m of t.matchAll(new RegExp(`\\b(?:${re})\\b`, 'g'))) all.push({ start: m.index!, end: m.index! + m[0].length, said: { weekday } });
  all.sort((a, b) => a.start - b.start);
  let target: DateSaid | null = null;
  let next: DateSaid | null = null;
  all.forEach((x, i) => {
    const after = t.slice(x.end);
    const isNew = !ROLE_TARGET.test(after) && (/\bto\s+(?:\S+\s+){0,3}$/.test(t.slice(0, x.start)) || /^\s*(?:ko\s+|pe\s+|par\s+)?(?:kar|kr|kardo|krdo|karo|rakh\w*|shift|move)\b/.test(after) || (all.length > 1 && i === all.length - 1));
    if (isNew) next = x.said;
    else target = x.said;
  });
  return { target, next };
}

const LEVEL: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6' };
const NOT_SUBJECT = /^(sem|semester|batch|session|class|lecture|part|line)$/;
/** "Arabic-I", "Hadith III" -> ["arabic 1", "hadith 3"]. */
function levels(t: string) {
  return [...t.matchAll(/\b([a-z]{3,})\s+(iii|ii|iv|vi|i|v)\b/g)].filter((m) => !NOT_SUBJECT.test(m[1])).map((m) => `${m[1]} ${LEVEL[m[2]]}`);
}

function shift(t: string): number | null {
  const NUM: Record<string, number> = { aadha: 0.5, adha: 0.5, aadhe: 0.5, half: 0.5, ek: 1, aik: 1, one: 1, do: 2, two: 2, dedh: 1.5, derh: 1.5, dhai: 2.5 };
  const a = /\b(\d{1,3}|aadha|adha|aadhe|half|ek|aik|one|do|two|dedh|derh|dhai)\s*(min|mins|minute|minutes|minat|mint|ghanta|ghante|ghanty|ghantay|hour|hours|hr|hrs)\s*(?:ke\s+liye\s+|tak\s+)?(late|baad|bad|aage|agay|age|later|delay|pehle|pehley|early|jaldi|peeche|pichay|peechay|before|earlier)\b/.exec(t);
  const b = a ? null : /\b(late|delay|aage|agay|pehle|early|jaldi)\s+(?:by\s+|kar\w*\s+)?(\d{1,3}|aadha|adha|half|ek|one|do|two|dedh)\s*(min|mins|minute|minutes|minat|ghanta|ghante|hour|hours|hr|hrs)\b/.exec(t);
  if (!a && !b) return null;
  const [n, unit, dir] = a ? [a[1], a[2], a[3]] : [b![2], b![3], b![1]];
  const v = /^\d+$/.test(n) ? Number(n) : NUM[n] ?? 0;
  const mins = /^(min|mins|minute|minutes|minat|mint)$/.test(unit) ? v : v * 60;
  if (!mins || mins > 600) return null;
  return /^(pehle|pehley|early|jaldi|peeche|pichay|peechay|before|earlier)$/.test(dir) ? -mins : mins;
}

// Words that say nothing about which class.
const STOP = new Set(
  ('ki ke ka ko se sy wali wala wale waly walay vali vala class classes klas zoom id link links meeting meetings lecture session ' +
    'kar kr karo kro kardo krdo karden kardein do den dein dain de dena hai hain he hen ha ho hogi hoga gi ga hon ' +
    'delete del dlt cancel cancelled cncl remove hata hatado hatao mita mitado mitao khatam khtm band nikal nikalo nahi nahin nai nhi off not live chhuti chutti leave ' +
    'time timing timings shift shifted move moved change changed rescheduled postponed new instead jagah badal badlo badlein rakh rakho reschedule postpone late baad bad aage agay age later delay pehle pehley early jaldi peeche pichay peechay before earlier ' +
    'min mins minute minutes minat mint ghanta ghante ghanty hour hours hr hrs aadha adha half ek aik one two dedh derh dhai saade sade sarhe sawa sava paune pone ' +
    'aur or and is us isi usi ye yeh woh wo this that abhi abhee last akhri aakhri latest recent wali batch no number sem semester ' +
    'sunday monday tuesday wednesday thursday friday saturday itwar peer mangal budh jumerat juma jumma ' +
    'aaj aj today kal kl tomorrow parson parso subah sham shaam raat rat dopahar dopehar morning evening night pm am baje bje bajay bajy bajey oclock ' +
    'students student bachon bachchon talaba mat na batao bataen bhejo reminder notify message without please plz pls ji jee sab dono donon saari sari saare sare tamam all both ' +
    'mein men me par pe tak to the a an for on of my our please bhai sir zara zra kindly foran fauran mehrbani shukriya thanks thank you okay ok').split(' ')
);

/** Reads an order about existing classes. null when the text is not one. */
export function parseCommand(text: string): Command | null {
  const t = norm(text).slice(0, 400);
  if (!t || t.length > 300) return null;
  const sh = shift(t);
  const ts = times(t);
  const cancel = CANCEL.test(t);

  // Times: "8 baje wali" names the class; any other time is the new time.
  let targetTime: TimeSaid | null = null;
  let newTime: TimeSaid | null = null;
  const free: typeof ts = [];
  for (const x of ts) {
    if (ROLE_TARGET.test(t.slice(x.end))) targetTime = x.time;
    else free.push(x);
  }
  // "7:30 PM class, change the time to 7:00 PM": the one after "to" (else the last) is new, the other names the class.
  const said = (x: (typeof ts)[number], re: RegExp) => re.test(t.slice(0, x.start));
  const OLD = /\b(from|instead of|was)\s+$/;
  const fresh = free.filter((x) => !said(x, OLD));
  const newer = fresh.find((x) => said(x, /\bto\s+$/)) ?? fresh[fresh.length - 1] ?? free[free.length - 1];
  if (newer) newTime = newer.time;
  if (!targetTime) targetTime = (free.find((x) => x !== newer && said(x, OLD)) ?? free.find((x) => x !== newer))?.time ?? null;
  const day = dates(t);
  const move = sh !== null || (newTime !== null && (MOVE_WORD.test(t) || CHANGE.test(t))) || (/\b(reschedule|postpone|shift|move)\b/.test(t) && DAY.some(([re]) => new RegExp(re.source).test(t))) || (day.next !== null && CHANGE.test(t));
  if (!move && !cancel) return null;
  const verb: Verb = move && !(cancel && newTime === null && sh === null) ? 'move' : 'cancel';
  if (verb === 'cancel' && newTime && !targetTime) {
    targetTime = newTime; // "8 baje cancel" names the class
    newTime = null;
  }

  let targetDay: number | null = null;
  let newDay: number | null = null;
  for (const [re, n] of DAY) {
    for (const m of t.matchAll(re)) {
      const after = t.slice(m.index! + m[0].length);
      if (ROLE_TARGET.test(after) || /^\s*(?:\d{1,2}(?::\d{2})?\s*(?:baje|bje|am|pm)?\s*)?(?:wali|wala|ki|ke)\b/.test(after) && verb === 'cancel') targetDay = n;
      else if (verb === 'move') newDay = n;
      else targetDay = n;
    }
  }

  const batchNo = Number((/\bbatch\s*(?:no|number)?\s*#?\s*(\d{1,3})\b/.exec(t) ?? /#\s*(\d{1,3})\b/.exec(t))?.[1] ?? NaN);
  const names = nameWords(t.replace(DATE, ' ').replace(/\d+(:\d+)?/g, ' ')).filter((x) => x.length >= 3 && !STOP.has(x));

  return {
    verb,
    targetDay,
    targetTime,
    targetDate: verb === 'move' ? day.target : day.target ?? day.next,
    semester: semesterIn(t),
    levels: levels(t),
    batchNo: Number.isFinite(batchNo) ? batchNo : null,
    names: [...new Set(names)],
    pointsBack: /\b(ye|yeh|is|isi|wo|woh|us|usi|this|that|abhi|abhee|last|akhri|aakhri|latest|recent)\b/.test(t),
    all: /\b(dono|donon|sab|saari|sari|saare|sare|tamam|all|both)\b/.test(t),
    newDay,
    newDate: verb === 'move' ? day.next : null,
    newTime,
    shiftMin: sh,
    notify: !/\b(students?|bachon|bachchon|talaba)\s+(?:ko\s+)?(?:mat|na|nahi|nhi)\s+(?:batao|bataen|bataein|bhejo|batana)\b|\b(?:no|without|bina)\s+(?:reminder|notice|message)\b|\breminder\s+(?:mat|na|nahi)\b/.test(t),
  };
}

/**
 * The same, for text typed on the schedule page: there most text is a note for the students, so a change must be
 * asked for in clear words, and talk about exams, fees and the like is never taken as one
 * (unless that word is in the name of a class: `known` = the names of the coming classes).
 */
export function parseOrder(text: string, known = ''): Command | null {
  const t = norm(text);
  const names = norm(known).split(' ');
  const other = t.match(/\b(exam|exams|quiz|test|viva|assignment|assignments|fee|fees|result|results|form|certificate)\b/g) ?? [];
  if (other.some((w) => !names.includes(w))) return null;
  const c = parseCommand(text);
  if (!c) return null;
  if (c.verb === 'cancel') return c.names.length || c.targetTime ? c : null;
  return c.shiftMin !== null || CHANGE.test(t) ? c : null;
}

export type ClassItem = { id: number; when: string; text: string }; // when = "2026-12-21T19:30" Pakistan time

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** The calendar day meant by "26 Dec" or "Monday", seen from today; `later` = never today itself (a new day). */
function onDate(d: DateSaid, today: string, later: boolean) {
  if ('md' in d) {
    const y = Number(today.slice(0, 4));
    const near = [y - 1, y, y + 1].map((n) => `${n}-${d.md}`).sort((a, b) => Math.abs(Date.parse(a) - Date.parse(today)) - Math.abs(Date.parse(b) - Date.parse(today)))[0];
    return Number.isNaN(Date.parse(near)) ? null : near;
  }
  const gap = (d.weekday - new Date(`${today}T00:00:00Z`).getUTCDay() + 7) % 7;
  return addDays(today, gap || (later ? 7 : 0));
}
const fits = (w: TimeSaid, when: string) => w.hours.includes(Number(when.slice(11, 13))) && w.minute === Number(when.slice(14, 16));
const nameHit = (word: string, text: string) => nameWords(text).some((x) => x === word || (x.length >= 3 && similarity(word, x) >= 0.6));

export type Pick = { ok: true; hits: ClassItem[]; unsure: boolean } | { ok: false; error: string };

/**
 * Which classes the order is about. `replied` = classes of the message it replies to; `recent` = the classes
 * the last answer was about (for "ye wali", "abhi wali").
 */
export function pickClasses(c: Command, list: ClassItem[], today: string, replied: number[] | null, recent: number[]): Pick {
  let pool = list;
  if (replied) {
    pool = list.filter((x) => replied.includes(x.id));
    if (!pool.length) return { ok: false, error: 'Us message wali class khatam ho chuki hai, hata di gayi hai, ya mili nahi.' };
  }
  const filtered = c.targetDay !== null || c.targetDate !== null || c.semester !== null || c.targetTime !== null || c.batchNo !== null;
  // Words that fit no class at all are just talk, not a filter.
  const names = c.names.filter((w) => pool.some((x) => nameHit(w, x.text)));
  // A name was said but fits nothing: never fall back to some other class.
  if (c.names.length && !names.length)
    return { ok: false, error: `“${c.names.join(' ')}” ki koi aane wali class nahi mili. Aaj ki classes dekhne ke liye *aaj* bhejen, ya us class wale mere message par reply karen.` };
  if (!replied && !filtered && !names.length) {
    if (c.pointsBack && recent.length) pool = list.filter((x) => recent.includes(x.id));
    else if (pool.length !== 1)
      return { ok: false, error: 'Kaun si class? Us class wale mere message par reply karen, ya naam likhen, maslan *Hadith ki 8 baje wali class cancel*. Aaj ki classes ke liye *aaj* bhejen.' };
    if (!pool.length) return { ok: false, error: 'Woh class khatam ho chuki hai ya hata di gayi hai.' };
  }
  const levelOf = (x: ClassItem) => levels(norm(x.text));
  const level = c.levels.filter((l) => pool.some((x) => levelOf(x).includes(l)));
  const sem = pool.some((x) => semesterIn(x.text) === c.semester) ? c.semester : null;
  const day = c.targetDate ? onDate(c.targetDate, today, false) : null;
  const hits = pool.filter((x) => {
    if (c.targetDate && x.when.slice(0, 10) !== day) return false;
    if (c.semester !== null && (sem !== null ? semesterIn(x.text) !== sem : semesterIn(x.text) !== null)) return false;
    if (!level.every((l) => levelOf(x).includes(l))) return false;
    if (c.targetDay !== null && x.when.slice(0, 10) !== addDays(today, c.targetDay)) return false;
    if (c.targetTime && !fits(c.targetTime, x.when)) return false;
    if (c.batchNo !== null && !new RegExp(`(?:#|\\bbatch)\\s*#?\\s*0*${c.batchNo}\\b`, 'i').test(x.text)) return false;
    return names.every((w) => nameHit(w, x.text));
  });
  if (!hits.length) return { ok: false, error: 'Aisi koi aane wali class nahi mili. Aaj ki classes ke liye *aaj* bhejen.' };
  return { ok: true, hits, unsure: hits.length > 1 && !c.all };
}

/** The new time for a class being moved, or why not. "when" stays Pakistan time. */
export function newWhen(c: Command, oldWhen: string, today: string): string | null {
  let date = (c.newDate && onDate(c.newDate, today, true)) || (c.newDay !== null ? addDays(today, c.newDay) : oldWhen.slice(0, 10));
  let h = Number(oldWhen.slice(11, 13));
  let m = Number(oldWhen.slice(14, 16));
  if (c.newTime) {
    // "9 baje" without am/pm: the one nearer the class's own time.
    h = [...c.newTime.hours].sort((a, b) => Math.abs(a - h) - Math.abs(b - h))[0];
    m = c.newTime.minute;
  }
  if (c.shiftMin) {
    const d = new Date(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`);
    d.setUTCMinutes(d.getUTCMinutes() + c.shiftMin);
    const iso = d.toISOString();
    date = iso.slice(0, 10);
    h = Number(iso.slice(11, 13));
    m = Number(iso.slice(14, 16));
  }
  const when = `${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return when === oldWhen ? null : when;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Session #04 (19 Dec 26)" keeps its name but shows the new date. */
export function retitle(title: string, when: string) {
  const [y, mo, d] = when.slice(0, 10).split('-').map(Number);
  return title.replace(/\(\d{1,2} [A-Z][a-z]{2} \d{2}\)/, `(${String(d).padStart(2, '0')} ${MON[mo - 1]} ${String(y).slice(2)})`);
}

/** "sirf 2", "only 1 aur 3", "2 wali" while a choice waits -> [2] / [1, 3]. */
export function onlyNumbers(text: string): number[] | null {
  const m = /^(?:sirf|only|bas|just|srf)?\s*(?:line\s*|number\s*|no\s*)?((?:\d{1,2}\s*(?:,|aur|or|and|&)?\s*)+)(?:wali|wala|wale|number|line)?$/.exec(norm(text));
  if (!m) return null;
  const nums = [...m[1].matchAll(/\d{1,2}/g)].map((x) => Number(x[0]));
  return nums.length ? nums : null;
}
