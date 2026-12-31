import 'server-only';
import crypto from 'node:crypto';
import { audit, query, queryOne } from '@/lib/db';
import { pollUpdates, sendText, whatsappReady, type Inbound } from '@/lib/whatsapp';
import { batchNamed, buildPlan, officeNote, wholeNote, orderRow, runPlan, upcomingClasses, type Option, type PlanRow } from '@/lib/scheduleCore';
import { openOrder } from '@/lib/announcements';
import { noticeFor } from '@/lib/noticeText';
import { todaysVivas } from '@/lib/lor';
import { siteUrl } from '@/lib/siteUrl';
import { applyWords, NO, skipNumbers, TODAY, YES } from '@/lib/scheduleWords';
import { pkTime, todaysClasses } from '@/lib/scheduleToday';
import { askHours, dayPlan, pickers, savedTimetable, toBatch } from '@/lib/timetable';
import { changePlan, dayAsked } from '@/lib/planWords';
import { newWhen, onlyNumbers, parseCommand, pickClasses, retitle, type ClassItem, type Command } from '@/lib/agentCommands';

/**
 * The office's WhatsApp assistant. It works for one LMS admin only:
 *  - linked with a one-time code made in System settings (expires in 15 minutes);
 *  - every change is proposed first and done only after the admin replies "yes";
 *  - a proposal waits for that "yes" until its last class time has passed (at most 18 hours); it also
 *    shows in Daily schedule, where the admin can create or drop it too;
 *  - with a timetable saved, it proposes the next day's classes each evening (and today's in the morning if none was
 *    made): the same proposal, the same "yes";
 *  - reminders: today's classes and vivas each morning, each class 30 minutes and each LoR viva 10 minutes before it starts.
 */
type State = {
  offset: number | null;
  owner: string | null; // "user:<id>" of the linked WhatsApp account
  adminId: number | null; // the LMS admin it acts as
  linkHash: string | null; // sha256 of the one-time link code
  linkUntil: number | null;
  linkBy: number | null;
  pending: { rows: PlanRow[]; at: number; accounts?: Option[]; choose?: boolean; /** A notice whose students are not known yet: the next message names them. */ who?: boolean; src?: string; msgIds?: string[]; /** Proposed from the timetable for this day. */ day?: string } | null;
  refs: { m: string; ids: number[] }[]; // which classes each message was about, for replies ("ye wala delete kar do")
  recent: number[]; // the classes the last answer was about
  reminded: number[]; // older form of `told`, kept as it is
  told: string[]; // "c<class id>-<time>" and "v<request id>-<time>" already reminded: a new time is told again
  morningDay: string;
  askedDay: string; // the evening the next day was proposed from the timetable
  dayAsked: string; // the day (and timetable) whose own classes were asked about on the day itself
  noDay: string; // the day whose proposal was answered with no
  seen: string[]; // last message ids handled (a poll may repeat)
};

const EMPTY: State = { offset: null, owner: null, adminId: null, linkHash: null, linkUntil: null, linkBy: null, pending: null, refs: [], recent: [], reminded: [], told: [], morningDay: '', askedDay: '', dayAsked: '', noDay: '', seen: [] };
/** A waiting proposal is dropped once all its classes are in the past, or after 18 hours. */
function pendingStale(p: NonNullable<State['pending']>) {
  if (!p.day && Date.now() - p.at > 18 * 3600_000) return true;
  const times = p.rows.filter((r) => (r.on || p.day) && r.when).map((r) => Date.parse(`${r.when}:00+05:00`)).filter(Number.isFinite);
  return times.length > 0 && Math.max(...times) < Date.now();
}

/** Daily schedule: the WhatsApp proposal still waiting for "yes", if any. */
export async function waitingPlan() {
  const s = await loadState();
  if (!s.pending || pendingStale(s.pending)) return null;
  return { at: s.pending.at, rows: s.pending.rows, accounts: s.pending.accounts ?? [], choose: !!s.pending.choose, day: s.pending.day ?? null };
}

/**
 * Daily schedule: the admin creates (ok) or drops the waiting WhatsApp proposal from the LMS.
 * `at` must match, so a proposal that changed on WhatsApp in the meantime is never done by mistake.
 */
export async function decideWaitingPlan(adminId: number, at: number, ok: boolean): Promise<{ ok: boolean; error?: string; text?: string }> {
  const s = await loadState();
  if (!s.pending || pendingStale(s.pending)) return { ok: false, error: 'Nothing is waiting any more.' };
  if (s.pending.at !== at) return { ok: false, error: 'It changed on WhatsApp. Reload the page and check it again.' };
  if (ok && s.pending.choose) return { ok: false, error: 'Choose the classes on WhatsApp first.' };
  const rows = s.pending.rows;
  s.pending = null;
  await saveState(s, adminId);
  if (!ok) {
    await audit(adminId, 'update', 'setting', null, { whatsapp: 'proposal dropped in LMS' });
    if (s.owner) await sendText(s.owner, 'Schedule LMS se chhor diya gaya. ❌').catch(() => {});
    return { ok: true, text: 'Dropped.' };
  }
  const res = await runPlan(adminId, rows, 'whatsapp');
  if (!res.ok) return { ok: false, error: res.error };
  const good = res.done.filter((d) => d.ok).length;
  if (s.owner) await sendText(s.owner, `Schedule LMS se bana diya gaya: ${good} kaam ho gaye. ✅`).catch(() => {});
  return { ok: true, text: `${good} done${res.done.length > good ? `, ${res.done.length - good} failed` : ''}.` };
}

/** Daily schedule: the waiting proposal's rows, to change them in the LMS before creating. Nothing changes here. */
export async function waitingRows(at: number): Promise<PlanRow[] | null> {
  const s = await loadState();
  if (!s.pending || pendingStale(s.pending) || s.pending.at !== at) return null;
  return s.pending.rows;
}

/**
 * Daily schedule: the admin changed the proposal in the LMS and confirmed it. The proposal is taken off
 * WhatsApp first (so a "yes" there cannot create it twice); returns false when it was no longer waiting.
 */
export async function takeWaitingPlan(adminId: number, at: number): Promise<boolean> {
  const s = await loadState();
  if (!s.pending || s.pending.at !== at) return false;
  s.pending = null;
  await saveState(s, adminId);
  return true;
}

/**
 * Daily schedule: the admin made this day's classes from the timetable in the LMS, so the same question on WhatsApp is
 * closed (a "yes" there must not make them again).
 */
export async function closeDayAsked(adminId: number, days: string[], made: number) {
  const s = await loadState();
  const day = s.pending?.day;
  if (!day || !days.includes(day)) return;
  s.pending = null;
  await saveState(s, adminId);
  if (s.owner) await sendText(s.owner, `${dayName(day)} ki classes LMS se bana di gayin: ${made}. ✅`).catch(() => {});
}

/** A short note to the owner on WhatsApp; never throws. */
export async function tellOwner(text: string) {
  const s = await loadState();
  if (s.owner) await sendText(s.owner, text).catch(() => {});
}

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export async function loadState(): Promise<State> {
  const r = await queryOne<{ value: Partial<State> }>("SELECT value FROM app_settings WHERE key = 'whatsapp'");
  return { ...EMPTY, ...(r?.value ?? {}) };
}

export async function saveState(s: State, by: number | null = null) {
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('whatsapp', $1::text::jsonb, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = COALESCE(EXCLUDED.updated_by, app_settings.updated_by), updated_at = now()`,
    [JSON.stringify(s), by]
  );
}

/** System settings: a new one-time code. Only its hash is kept. */
export async function newLinkCode(adminId: number) {
  const code = String(crypto.randomInt(100000, 1000000));
  const s = await loadState();
  s.linkHash = sha(code);
  s.linkUntil = Date.now() + 15 * 60_000;
  s.linkBy = adminId;
  await saveState(s, adminId);
  await audit(adminId, 'update', 'setting', null, { whatsapp: 'link code made' });
  return code;
}

export async function unlink(adminId: number) {
  const s = await loadState();
  Object.assign(s, { owner: null, adminId: null, linkHash: null, linkUntil: null, linkBy: null, pending: null });
  await saveState(s, adminId);
  await audit(adminId, 'update', 'setting', null, { whatsapp: 'unlinked' });
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
const tomorrow = () => new Date(Date.parse(`${today()}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const hourPk = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));

const HELP = [
  'Al Midrar LMS assistant',
  '• Office ka schedule wala message yahan paste karen: main bataunga kya karunga, aap *yes* likhen.',
  '• *yes* / *theek hai* — kar do   • *no* / *rehne do* — chhor do   • *skip 2,3* / *2 hata do* — yeh lines chhor do',
  '• Har class ka Zoom apne alfaaz mein: *Sem 2 ki dono classes Zoom 2 se, baqi main Zoom se* / *line 3 zoom 2 se*',
  '• Class badalni ho to apne alfaaz mein likhen, ya us class wale mere message par reply karen: *Hadith ki 8 baje wali class cancel* / *ye wala link delete kar do* / *Tafseer ka time saade 8 kar do* / *aaj wali class 30 min late kar do*',
  '• Orientation ka Zoom invite waisa hi paste karen: tamam students ko reminder jayega, Zoom ke direct button ke sath. Baad mein *orientation cancel* ya *orientation 7 baje kar do* bhi likh sakte hain.',
  '• *kal ka schedule* / *Friday ki classes*: timetable se us din ki classes bataunga. Badalne ke liye: *line 3 9 baje kar do*, *line 2 batch 27 mein*, *skip 4*',
  '• *today* / *aaj* — aaj ki classes',
].join('\n');

const LABEL: Record<PlanRow['action'], string> = { create: 'Nayi class', update: 'Time badlo', cancel: 'Class cancel', notice: 'Sirf notice', open: 'Tamam students ko', openoff: 'Cancel, tamam students ko batao' };

function describe(rows: PlanRow[], accounts: Option[] = []) {
  return rows
    .map((r, i) => {
      if (r.action === 'open' || r.action === 'openoff') {
        const at = r.when ? ` · ${r.when.slice(8, 10)}/${r.when.slice(5, 7)} ${pkTime(new Date(`${r.when}:00+05:00`))}` : '';
        const was = r.action === 'open' && r.existingLabel && r.existingId ? ` (pehle ${r.existingLabel})` : '';
        const what = r.action === 'openoff' ? '' : r.link ? ' · reminder + notification, andar Zoom ka direct button' : `\n   “${r.notice}”`;
        return `${i + 1}. ${LABEL[r.action]}: ${r.title}${at}${was}${what}${r.on ? '' : ' (chhor di)'}${r.note ? `\n   ⚠ ${roman(r.note)}` : ''}`;
      }
      const zoom = r.action === 'create' ? ` · Zoom: ${accounts.find((a) => a.id === r.account)?.label ?? 'Main'}` : '';
      const when = r.when ? ` · ${r.when.slice(8, 10)}/${r.when.slice(5, 7)} ${pkTime(new Date(`${r.when}:00+05:00`))}` : '';
      const link = r.when && r.lead ? ` (link ${pkTime(new Date(Date.parse(`${r.when}:00+05:00`) - r.lead * 60_000))} se)` : '';
      const off = r.on ? '' : ' (chhor di)';
      const was = r.action === 'update' && r.existingLabel ? ` (pehle ${r.existingLabel})` : '';
      const why = r.note && (!r.on || !r.batchId || (r.action === 'notice' && r.msgKind !== 'note') || (!r.subjectId && r.action === 'create')) ? `\n   ⚠ ${roman(r.note)}` : '';
      return `${i + 1}. ${LABEL[r.action]}: ${r.batchLabel || r.heading} · ${r.topic}${when}${link}${was}${zoom}${r.notify ? ' · students ko reminder' : ''}${off}${why}`;
    })
    .join('\n');
}

const dayName = (d: string) => {
  const n = Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86_400_000);
  const w = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00Z`));
  return n === 0 ? `Aaj (${w})` : n === 1 ? `Kal (${w})` : w;
};

/** The day from the timetable: one short line for each class. */
function describeDay(p: NonNullable<State['pending']>) {
  const lines = p.rows.map((r, i) => {
    const zoom = r.account ? ` · ${p.accounts?.find((a) => a.id === r.account)?.label ?? 'Zoom'}` : '';
    const other = r.when.slice(0, 10) !== p.day ? `${r.when.slice(8, 10)}/${r.when.slice(5, 7)} ` : '';
    return `${i + 1}. ${other}${pkTime(new Date(`${r.when}:00+05:00`))} · *${r.topic}*${/T\.A\./.test(r.title) ? ' (T.A.)' : ''} · ${r.batchLabel || r.heading}${zoom}${r.on ? '' : ' (chhor di)'}${!r.on && r.note ? `\n   ⚠ ${roman(r.note)}` : ''}`;
  });
  const on = p.rows.filter((r) => r.on).length;
  return `${dayName(p.day!)}, timetable ke mutabiq:\n${lines.join('\n')}\n\n${on ? `${on} ${on === 1 ? 'class' : 'classes'} banani ho to *yes*, chhorna ho to *no*.` : 'Abhi koi class chuni hui nahi.'} Badalna ho to: *line 2 9 baje kar do*, *line 3 batch 27 mein*, *skip 4*.${p.rows.some((r) => r.on && !r.notify) ? ' Students ko reminder nahi jayega.' : ''}`;
}

/** The plan that waits, as text with its question. */
const show = (p: NonNullable<State['pending']>) => (p.day ? describeDay(p) : `${describe(p.rows, p.accounts)}\n\nKarna ho to *yes*, chhorna ho to *no*.`);

/** Proposes a day from the timetable and lets it wait for "yes". null = nothing to propose. */
async function proposeDay(s: State, day: string): Promise<string | null> {
  const plan = await dayPlan(day);
  if (!plan?.rows.some((r) => r.on)) return null;
  s.pending = { rows: plan.rows, at: Date.now(), accounts: (await pickers([])).accounts, day };
  return `${describeDay(s.pending)}${plan.made.length ? `\n(${plan.made.length} pehle se bani hui hain.)` : ''}`;
}

type Reply = string | { text: string; about: number[] } | null;

/** The LMS keeps its own messages in English; over WhatsApp the assistant answers in Roman Urdu. */
const RU: [RegExp, string][] = [
  [/^Zoom class made\. The link opens at (.+?m)\./, 'Zoom class ban gayi. Link $1 se khul jayega.'],
  [/^Time changed, in Zoom too\. The link opens at (.+?m)\./, 'Time badal gaya, Zoom mein bhi. Link $1 se khul jayega.'],
  [/^Zoom class made\./, 'Zoom class ban gayi.'],
  [/^Time changed, in Zoom too\./, 'Time badal gaya, Zoom mein bhi.'],
  [/^Class removed, in Zoom too\./, 'Class hata di, Zoom se bhi.'],
  [/Students reminded\./, 'Students ko reminder chala gaya.'],
  [/^This class is already made: not made again\./, 'Yeh class pehle se bani hui hai, dobara nahi banayi.'],
  [/^Made already, with a change\./, 'Yeh badal kar banayi ja chuki hai.'],
  [/^Left out for this day\./, 'Is din ke liye chhor di gayi thi.'],
  [/^This class was made and then cancelled\./, 'Is din ki class cancel ki gayi thi.'],
  [/^The batch starts on (.+)\./, 'Yeh batch $1 se shuru hoga.'],
  [/^The batch ended on (.+)\./, 'Yeh batch $1 ko khatam ho gaya.'],
  [/^This week's class is already there: (.+)\./, 'Is hafte ki class pehle se hai: $1.'],
  [/^Not done\./, 'Nahi hua.'],
  [/^Already made: nothing to do\./, 'Pehle se bani hui hai: kuch karne ko nahi.'],
  [/^Revised timetable: the class moves to the new time\./, 'Naya timetable: class naye time par chali jayegi.'],
  [/^This session already has a class: its time is changed\./, 'Is session ki class pehle se hai: us ka time badla jayega.'],
  [/^Batch not found: pick it\./, 'Batch nahi mila.'],
  [/^Subject not found: pick it\./, 'Subject nahi mila.'],
  [/^Date or time missing: set it\./, 'Date ya time nahi likha.'],
  [/^No schedule found in this text\. Paste the office message as it is\./, 'Is message mein koi schedule nahi mila. Office ka message jaisa hai waisa paste karen.'],
  [/^Postponed: the class moves to the new time\./, 'Postpone: class naye time par chali jayegi.'],
  [/^Postponed, but the message gives no new day.*/, 'Postpone hui hai lekin naya din nahi likha.'],
  [/^Which class is it\? Tick the right one\./, 'Yehi class hai?'],
  [/^No coming class found(?: for “(.*?)”)?:.*/, 'Is naam ki koi aane wali class nahi mili: sirf students ko reminder jayega, koi class cancel nahi hogi.'],
  [/^It does not say orientation: check that it is for every student\./, 'Is mein orientation nahi likha: dekh len ke ye tamam students ke liye hai.'],
  [/^The time in this invitation is not Pakistan time: set it\./, 'Is invite ka time Pakistan ka nahi hai.'],
  [/^Every student is told, with a Join on Zoom button\./, 'Tamam students ko reminder chala gaya, Zoom ke direct button ke sath.'],
  [/^Changed\. Every student is told\./, 'Badal gaya. Tamam students ko bata diya.'],
  [/^Cancelled\. Every student is told\./, 'Cancel ho gaya. Tamam students ko bata diya.'],
  [/^Notice sent to every student\./, 'Notice tamam students ko chala gaya.'],
  [/^Hidden from the students\./, 'Students se hata diya.'],
  [/^Already sent: students see it now\./, 'Ye pehle hi bheja ja chuka hai, students ko nazar aa raha hai.'],
  [/^Already taken off\./, 'Ye pehle hi hataya ja chuka hai.'],
  [/^This is not a Zoom join link\./, 'Ye Zoom ka join link nahi hai.'],
  [/^Too many rows\./, 'Bahut zyada lines hain.'],
  [/^That time has already passed\./, 'Yeh time guzar chuka hai.'],
  [/^This class is open now and students may be in it.*/, 'Yeh class abhi khuli hai aur students shayad us mein hain, is liye is ka time nahi badal sakta. Naam badal sakte hain ya class lambi kar sakte hain. Kisi aur time chahiye to nayi class banayen.'],
  [/^Class not found\./, 'Class nahi mili.'],
  [/^Zoom did not accept the change\. Try again in a minute\./, 'Zoom ne badlao qubool nahi kiya. Ek minute baad dobara koshish karen.'],
  [/^I do not know “(.*?)”\. Zoom accounts: (.*)$/gm, 'Mujhe “$1” ka pata nahi. Zoom accounts: $2'],
  [/^Not sure which class you mean by “(.*?)”\. Use the line number, e\.g\. “line 2 zoom 2 se”\./gm, '“$1” se kaun si class murad hai, samajh nahi aaya. Line number likhen, maslan “line 2 zoom 2 se”.'],
  [/^Line ([\d, ]+) → /gm, 'Line $1 → '],
];
function roman(t: string | undefined | null): string {
  let s = String(t ?? '');
  for (const [re, to] of RU) s = s.replace(re, to);
  return s;
}

/** An order about classes that exist: proposes the change; the admin still replies "yes". */
async function command(s: State, c: Command, replied: number[] | null, src: string): Promise<Reply> {
  const list = await upcomingClasses();
  const items: ClassItem[] = list.map((x) => ({ id: Number(x.id), when: x.when, text: x.text }));
  const pick = pickClasses(c, items, today(), replied, s.recent);
  if (!pick.ok) return pick.error;
  const rows: PlanRow[] = [];
  for (const h of pick.hits) {
    const x = list.find((y) => Number(y.id) === h.id)!;
    const when = c.verb === 'move' ? newWhen(c, x.when, today()) : x.when;
    if (!when) return c.newTime || c.shiftMin || c.newDay !== null ? 'Class ka time pehle se yahi hai.' : 'Naya time batayen, maslan *9 baje kar do* ya *30 min late kar do*.';
    rows.push(orderRow(x, c.verb, when, { on: !pick.unsure, notify: c.notify }));
  }
  s.pending = { rows, at: Date.now(), choose: pick.unsure, src };
  const ids = pick.hits.map((h) => h.id);
  if (pick.unsure) {
    return {
      text: `${rows.length} classes milin:\n${describe(rows)}\n\nKaun si? *sirf 1*, *1 aur 2*, ya *dono* / *sab* likhen. Chhorna ho to *no*.`,
      about: ids,
    };
  }
  return { text: `Main yeh karunga:\n${describe(rows)}\n\nKarna ho to *yes*, chhorna ho to *no*.${c.notify ? ' Students ko reminder na bhejna ho to *students ko mat batao* likhen.' : ''}`, about: ids };
}

// A reaction on the message that shows the waiting plan answers it: 👍 = yes, 👎 = no.
const REACT_YES = new Set(['👍', '👍🏻', '👍🏼', '👍🏽', '👍🏾', '👍🏿', '✅', '👌', '🆗', '✔️']);
const REACT_NO = new Set(['👎', '👎🏻', '👎🏼', '👎🏽', '👎🏾', '👎🏿', '❌', '🚫']);

async function handle(s: State, m: Inbound): Promise<Reply> {
  if (m.type === 'reaction') {
    const emoji = m.reaction?.emoji ?? '';
    // Only the linked admin, only on the plan's own message, and a removed reaction does nothing.
    if (s.owner !== m.from || !emoji || !s.pending || !s.pending.msgIds?.includes(m.reaction?.message_id ?? '')) return null;
    if (REACT_YES.has(emoji)) return handle(s, { ...m, type: 'text', text: { body: 'yes' } });
    if (REACT_NO.has(emoji)) return handle(s, { ...m, type: 'text', text: { body: 'no' } });
    return 'Is message par 👍 = kar do, 👎 = chhor do.';
  }
  let text = (m.text?.body ?? '').trim().slice(0, 40_000);
  if (m.type !== 'text' || !text) return s.owner === m.from ? 'Sirf likh kar bhejen (text).' : null;
  // 👍 or 👎 sent as a message (not as a reaction) is a yes or no too.
  const marks = text.replace(/\s+/g, '').match(/\p{Extended_Pictographic}\p{Emoji_Modifier}?\uFE0F?/gu);
  if (marks && marks.join('') === text.replace(/\s+/g, '')) {
    if (marks.every((e) => REACT_YES.has(e) || REACT_YES.has(e.replace(/\uFE0F/g, '')))) text = 'yes';
    else if (marks.every((e) => REACT_NO.has(e) || REACT_NO.has(e.replace(/\uFE0F/g, '')))) text = 'no';
  }

  // Not linked yet: only the one-time code is accepted.
  if (!s.owner || s.owner !== m.from) {
    if (s.owner) return null; // someone else: say nothing
    const code = /^(?:link\s*)?(\d{6})$/i.exec(text)?.[1];
    if (code && s.linkHash && s.linkUntil && Date.now() < s.linkUntil && crypto.timingSafeEqual(Buffer.from(sha(code)), Buffer.from(s.linkHash))) {
      Object.assign(s, { owner: m.from, adminId: s.linkBy, linkHash: null, linkUntil: null });
      await audit(s.adminId, 'update', 'setting', null, { whatsapp: 'linked' });
      return `Jud gaya. ✅\n\n${HELP}`;
    }
    return 'Abhi juda nahi. LMS mein System settings > WhatsApp assistant kholen, "Connect my WhatsApp" dabayen aur jo code mile woh yahan bhejen.';
  }

  const word = text.toLowerCase().replace(/[.!]+$/, '');
  if (s.pending && pendingStale(s.pending)) s.pending = null;

  // A reply to one of the assistant's messages (or to the admin's own schedule message): that message's classes.
  const quoted = m.context?.id ?? m.context?.message_id;
  const replied = quoted ? s.refs.find((r) => r.m === String(quoted))?.ids ?? null : null;
  // Words that change the classes still waiting for "yes": another time, another batch, not this one.
  if (s.pending && !s.pending.choose && !s.pending.who && text.length <= 200 && s.pending.rows.some((r) => r.action === 'create') && (!quoted || s.pending.msgIds?.includes(String(quoted))) && !YES.test(word) && !NO.test(word) && !TODAY.test(word) && !skipNumbers(word)) {
    const p = s.pending;
    const c = changePlan(text, p.rows, today());
    if (c && 'ask' in c) return c.ask;
    if (c && 'rows' in c) {
      Object.assign(p, { rows: c.rows, at: Date.now() });
      return show(p);
    }
    if (c && 'batch' in c) {
      const moved = await Promise.all(c.batch.lines.map((n) => toBatch(p.rows[n - 1], c.batch.no, c.batch.semester)));
      if (moved.some((r) => !r)) return `Batch ${c.batch.no} mein yeh subject nahi mila. LMS (Daily schedule) mein batch chun len.`;
      p.rows = p.rows.map((r, i) => moved[c.batch.lines.indexOf(i + 1)] ?? r);
      p.at = Date.now();
      return show(p);
    }
  }
  const short = text.length <= 300 && !/topic\s*:|notification|time\s*table|kindly\s+note|assalam|السلام/i.test(text);
  if (quoted && short) {
    const c = parseCommand(text);
    if (c) {
      if (!replied) return 'Mujhe nahi pata woh message kis class ka hai. Class ka naam likhen, maslan *Hadith ki 8 baje wali class cancel*.';
      return command(s, c, replied, m.id);
    }
  }

  if (/^(help|menu|\?)$/.test(word)) return HELP;
  if (TODAY.test(word)) {
    const [list, vivas] = await Promise.all([todaysClasses(), todaysVivas()]);
    const more = vivas.length ? `\n\nAaj ke viva:\n${vivas.map((v) => `• ${pkTime(v.viva_at)} · ${v.name} (${v.ref}) · ${v.course}`).join('\n')}` : '';
    return list.length
      ? { text: `Aaj ki classes:\n${list.map((c) => `• ${pkTime(c.start_at)} (link ${pkTime(c.opens_at)} se) · ${c.subject} · ${c.course} · ${c.batch}`).join('\n')}\n\nBadalna ho to isi par reply karen, maslan *Hadith wali cancel* ya *8 baje wali 9 baje kar do*.${more}`, about: list.map((c) => Number(c.id)) }
      : `Aaj abhi koi class nahi bani.${more}`;
  }
  const asked = dayAsked(text, today());
  if (asked) {
    const plan = await proposeDay(s, asked);
    if (plan) return plan;
    if (!(await savedTimetable())) return 'Timetable abhi LMS mein nahi hai. Daily schedule > Timetable mein Word ya PDF file dalen, phir main har din ki classes khud bataunga.';
    const d = await dayPlan(asked);
    return d?.rows.length
      ? `${dayName(asked)}: timetable se banane ko kuch nahi.\n${d.rows.map((r) => `• ${r.topic} · ${roman(r.note)}`).join('\n')}`
      : d?.made.length ? `${dayName(asked)} ki sab classes ban chuki hain (${d.made.length}). ✅` : `${dayName(asked)}: timetable mein koi class nahi.`;
  }
  if (NO.test(word)) {
    const had = !!s.pending;
    if (s.pending?.day) s.noDay = s.pending.day;
    s.pending = null;
    return had ? 'Chhor diya. Kuch nahi badla.' : 'Abhi kuch baqi nahi.';
  }
  const skip = skipNumbers(word);
  if (skip) {
    if (!s.pending) return 'Abhi kuch baqi nahi.';
    for (const n of skip) if (s.pending.rows[n - 1]) s.pending.rows[n - 1].on = false;
    if (s.pending.day) return describeDay(s.pending);
    return `${describe(s.pending.rows, s.pending.accounts)}\n\nBaqi karna ho to *yes*, chhorna ho to *no*.`;
  }
  // A notice without a batch: this message says whose it is.
  if (s.pending?.who && !YES.test(word)) {
    const all = /^(?:sab|sabko|sab ko|saare|sare|tamam|all|everyone|every student)(?:\s+(?:students?|ko|ke liye|bachon|bachchon))*$/.test(word);
    const b = !all && text.length <= 120 ? await batchNamed(text) : null;
    if (all || b) {
      s.pending.rows = s.pending.rows.map((r) => {
        const notice = (r.notice || noticeFor(r.msgKind === 'cancelled' || r.msgKind === 'postponed' || r.msgKind === 'not_live' ? r.msgKind : 'note', r.topic === 'Notice' ? '' : r.topic, '', today())).slice(0, 600);
        return b
          ? { ...r, on: true, batchId: b.id, batchLabel: b.label, note: '' }
          : { ...r, on: true, action: 'open' as const, title: 'Notice from Al Midrar', link: '', notice, note: '' };
      });
      Object.assign(s.pending, { who: false, choose: false, at: Date.now() });
      return `${describe(s.pending.rows)}\n\nKarna ho to *yes*, chhorna ho to *no*.`;
    }
    if (text.length <= 120) return 'Is naam ka course nahi mila. Course ka naam likhen, maslan *Seerah 360*, ya *sab* likhen. Chhorna ho to *no*.';
  }
  // "Postponed" without a day: the answer is the new day ("kal", "parson 9 baje", "Monday").
  const noDay = !!s.pending?.choose && !s.pending.who && s.pending.rows.every((r) => r.msgKind === 'postponed');
  if (s.pending && noDay && short) {
    const c = parseCommand(`${text} kar do postpone`);
    const rows = c?.verb === 'move' ? s.pending.rows.map((r) => ({ r, when: newWhen(c, r.when, today()) })) : [];
    if (rows.length && rows.every((x) => x.when)) {
      s.pending.rows = rows.map(({ r, when }) => ({ ...r, on: true, when: when!, title: retitle(r.title, when!), note: '' }));
      Object.assign(s.pending, { choose: false, at: Date.now() });
      return `${describe(s.pending.rows)}\n\nKarna ho to *yes*, chhorna ho to *no*.`;
    }
  }
  if (s.pending?.choose && !s.pending.who && !noDay) {
    const all = /^(dono|donon|sab|saari|sari|all|both|dono classes|sab classes)$/.test(word);
    const nums = all ? s.pending.rows.map((_, i) => i + 1) : onlyNumbers(word);
    if (nums) {
      s.pending.rows.forEach((r, i) => (r.on = nums.includes(i + 1)));
      s.pending.choose = false;
      s.pending.at = Date.now();
      return `${describe(s.pending.rows)}\n\nKarna ho to *yes*, chhorna ho to *no*.`;
    }
  }
  if (s.pending && /\b(students?|bachon|bachchon|talaba)\s+(?:ko\s+)?(?:mat|na|nahi|nhi)\s+(?:batao|bataen|bataein|bhejo|batana)\b|^(no reminder|without reminder|reminder mat bhejo)$/.test(word)) {
    for (const r of s.pending.rows) r.notify = false;
    if (s.pending.day) return describeDay(s.pending);
    return `${describe(s.pending.rows, s.pending.accounts)}\n\nStudents ko reminder nahi jayega. Karna ho to *yes*, chhorna ho to *no*.`;
  }
  if (YES.test(word)) {
    if (!s.pending) return 'Abhi kuch baqi nahi. Pehle schedule paste karen.';
    if (s.pending.who) return 'Pehle batayen kis ko bhejna hai: course ka naam, ya *sab*.';
    if (noDay) return 'Pehle naya din batayen, maslan *kal* ya *parson 8:30 baje*.';
    if (s.pending.choose) return 'Pehle batayen kaun si class: *sirf 1*, *1 aur 2*, ya *dono*.';
    if (!s.adminId) return 'System settings se dobara joren.';
    const rows = s.pending.rows;
    const src = s.pending.src;
    s.pending = null;
    const res = await runPlan(s.adminId, rows, 'whatsapp');
    if (!res.ok) return roman(res.error);
    if (!res.done.length) return 'Karne ko kuch nahi.';
    const byKey = new Map(rows.map((r, i) => [r.key, i + 1]));
    // Say where each class went: batch, subject and time, so the office can find it in the LMS.
    const where = new Map(rows.map((r) => [r.key, [r.batchLabel || r.heading, r.topic, r.when ? `${r.when.slice(8, 10)}/${r.when.slice(5, 7)} ${pkTime(new Date(`${r.when}:00+05:00`))}` : ''].filter(Boolean).join(' · ')]));
    const about = res.done.filter((d) => d.ok && d.id).map((d) => d.id!);
    if (src && about.length) remember(s, src, about);
    return {
      text: `${res.done.map((d) => `${d.ok ? '✅' : '❌'} ${byKey.get(d.key)}. ${roman(d.text)}\n   ${where.get(d.key) ?? ''}`).join('\n')}\n\n${rows.every((r) => r.action === 'open' || r.action === 'openoff') ? 'LMS mein dekhen: Daily schedule, Reminders.' : 'LMS mein dekhen: Daily schedule, ya batch ka page. Baad mein class badalni ho to isi message par reply karen, maslan *time 9 kar do* ya *delete kar do*.'}`,
      about,
    };
  }

  // Words about a waiting proposal ("Sem 2 ki dono classes Zoom 2 se"), unless this is a new schedule message.
  if (s.pending && !/topic\s*:|notification|time\s*table|kindly\s+note|assalam|السلام/i.test(text)) {
    const w = applyWords(text, s.pending.rows, s.pending.accounts ?? []);
    if (w.understood) {
      s.pending.rows = w.rows;
      s.pending.at = Date.now();
      return `${roman(w.reply)}\n\n${show(s.pending)}`;
    }
  }

  // About an orientation that is already announced: "orientation cancel", "orientation 7 baje kar do".
  const open = /zoom\.us\/j\//i.test(text) ? null : await openOrder(text);
  if (open) {
    if (!open.length) return 'Naya time batayen, maslan *orientation 7 baje kar do*.';
    const choose = open.length > 1;
    s.pending = { rows: open, at: Date.now(), choose, src: m.id };
    return choose
      ? `Kaun si?\n${describe(open.map((r) => ({ ...r, on: true })))}\n\n*sirf 1* ya *sab* likhen. Chhorna ho to *no*.`
      : `Main yeh karunga:\n${describe(open)}\n\nKarna ho to *yes*, chhorna ho to *no*.`;
  }

  // An order about classes that exist: "Hadith ki 8 baje wali class cancel", "ye wala time 9 kar do".
  if (short) {
    const c = parseCommand(text);
    if (c) return command(s, c, null, m.id);
  }

  const plan = await buildPlan(text);
  // Any message of the office's own (it names Midrar) is a schedule or a notice for students, never nothing.
  const ours = text.length >= 40 && /midrar|مدرار/i.test(text);
  const askWho = (found: PlanRow[]) => {
    const rows = found.map((r) => ({ ...r, notice: r.notice || wholeNote(text) }));
    s.pending = { rows, at: Date.now(), choose: true, who: true, src: m.id };
    return `Yeh students ke liye notice lagta hai:\n“${rows[0].notice}”\n\nKis ko bhejna hai? Course ka naam likhen, maslan *Seerah 360*, ya *sab* likhen. Chhorna ho to *no*.`;
  };
  if (!plan.ok) {
    const note = officeNote(text);
    return note && !s.pending ? askWho([note]) : `${roman(plan.error)}\n\n${HELP}`;
  }
  // Over WhatsApp nothing can be picked from a list, so a line with a missing batch or subject is left out.
  for (const r of plan.rows) if (r.action !== 'open' && r.action !== 'openoff') if (!r.batchId || (r.action === 'create' && (!r.subjectId || !r.when))) r.on = false;
  // Nothing in it can be done: never let it replace a schedule that is still waiting.
  // The message is about a class, but more than one fits: ask which.
  const ask = !plan.rows.some((r) => r.on) && plan.rows.every((r) => r.action === 'cancel' && r.existingId);
  const undated = plan.rows.length > 0 && plan.rows.every((r) => !r.on && r.msgKind === 'postponed' && r.existingId);
  if (undated) {
    s.pending = { rows: plan.rows, at: Date.now(), accounts: plan.accounts, choose: true, src: m.id };
    return `Yeh class postpone hui hai, lekin message mein naya din nahi likha:\n${plan.rows.map((r) => `• ${r.batchLabel} · ${r.topic} (abhi ${r.existingLabel})`).join('\n')}\n\nNaya din batayen, maslan *kal* ya *parson 8:30 baje*. Chhorna ho to *no*.`;
  }
  if (ask) {
    s.pending = { rows: plan.rows, at: Date.now(), accounts: plan.accounts, choose: true, src: m.id };
    return `Yeh message kis class ka hai?\n${describe(plan.rows.map((r) => ({ ...r, on: true, note: '' })))}\n\n*sirf 1*, *1 aur 2*, ya *sab* likhen. Chhorna ho to *no*.`;
  }
  const invite = plan.rows.find((r) => r.action === 'open');
  if (!plan.rows.some((r) => r.on) && invite) return `Yeh Zoom ka invite samajh aa gaya: *${invite.title}*${invite.when ? ` · ${invite.when.slice(8, 10)}/${invite.when.slice(5, 7)} ${pkTime(new Date(`${invite.when}:00+05:00`))}` : ''}\n\n⚠ ${roman(invite.note)}\nSahi date aur time wala invite dobara bhejen.${s.pending ? '\n\nPichla schedule abhi bhi intezar mein hai.' : ''}`;
  if (!plan.rows.some((r) => r.on) && ours && !s.pending && plan.rows.every((r) => r.action === 'notice' && !r.batchId)) return askWho(plan.rows);
  if (!plan.rows.some((r) => r.on))
    return s.pending
      ? `Is message mein koi schedule nahi mila.\n\nPichla schedule abhi bhi intezar mein hai:\n${show(s.pending)}`
      : `Is message mein koi schedule nahi mila. Office ka poora message paste karen.\n\n${HELP}`;
  s.pending = { rows: plan.rows, at: Date.now(), accounts: plan.accounts, src: m.id };
  const warned = describe(plan.rows.filter((r) => r.action !== 'open' && r.action !== 'openoff' && (r.action !== 'notice' || !r.batchId)), plan.accounts).includes('⚠');
  if (plan.rows.length === 1 && invite) return `Main yeh karunga:\n${describe(plan.rows)}\n\nKarna ho to *yes*, chhorna ho to *no*.`;
  return `Maine yeh parha:\n${describe(plan.rows, plan.accounts)}\n\nKarna ho to *yes*, koi line chhorni ho to *skip 2*, sab chhorna ho to *no*. Zoom apne alfaaz mein chunen, maslan *line 2 zoom 2 se*.${warned ? '\n⚠ = us line ka batch, subject ya time nahi mila: LMS (Daily schedule) mein theek karen ya skip karen.' : ''}`;
}

async function reminders(s: State): Promise<{ text: string; about: number[] }[]> {
  const out: { text: string; about: number[] }[] = [];
  const list = await todaysClasses();
  const vivas = await todaysVivas();
  const vivaLines = vivas.length ? `\n\nAaj ke viva:\n${vivas.map((v) => `• ${pkTime(v.viva_at)} · ${v.name} (${v.ref}) · ${v.course}`).join('\n')}` : '';
  const morning = s.morningDay !== today() && hourPk() >= 8;
  if (morning && s.pending && pendingStale(s.pending)) s.pending = null;
  const left = () => (s.pending?.day === today() ? `Yeh abhi baqi hai:\n${describeDay(s.pending)}` : '');
  // On the day itself: its classes from the timetable that are not made yet, unless they were turned down. Asked once a
  // day; a timetable saved later that day is asked too. While another question waits, this one comes after it.
  let ask = '';
  const { eve, day } = await askHours();
  if (day && hourPk() >= day && (!s.pending || pendingStale(s.pending) || s.pending.day === today())) {
    const t = await savedTimetable();
    const key = t ? `${today()} ${t.id}` : '';
    if (key && s.dayAsked !== key) {
      s.dayAsked = key;
      ask = left() || (s.noDay === today() ? '' : (await proposeDay(s, today())) ?? '');
    }
  }
  if (morning) {
    s.morningDay = today();
    out.push({
      text: (ask || left() ? `Subah bakhair. ${ask || left()}` : list.length
        ? `Subah bakhair. Aaj ki classes:\n${list.map((c) => `• ${pkTime(c.start_at)} · ${c.subject} · ${c.course}`).join('\n')}\n\nKoi class reh gayi ho to schedule yahan paste karen.`
        : 'Subah bakhair. Aaj ki koi class abhi nahi bani: aaj ka schedule yahan paste karen.') + vivaLines,
      about: list.map((c) => Number(c.id)),
    });
  } else if (ask) out.push({ text: ask, about: [] });
  // In the evening: tomorrow from the timetable. While another question waits, it is asked after that one.
  if (s.askedDay !== today() && !(s.pending && !pendingStale(s.pending))) {
    if (eve && hourPk() >= eve) {
      s.askedDay = today();
      const plan = await proposeDay(s, tomorrow());
      if (plan) out.push({ text: plan, about: [] });
    }
  }
  const now = Date.now();
  for (const c of list) {
    const mins = (new Date(c.start_at).getTime() - now) / 60_000;
    const key = `c${c.id}-${new Date(c.start_at).getTime() / 1000}`;
    if (mins > 0 && mins <= 30.5 && !s.told.includes(key)) {
      s.told.push(key);
      out.push({ text: `⏰ ${Math.round(mins)} minute mein: ${c.subject} · ${c.course} · ${c.batch} (${pkTime(c.start_at)})`, about: [Number(c.id)] });
    }
  }
  for (const v of vivas) {
    const mins = (new Date(v.viva_at).getTime() - now) / 60_000;
    const key = `v${v.id}-${new Date(v.viva_at).getTime() / 1000}`;
    if (mins > 0 && mins <= 10.5 && !s.told.includes(key)) {
      s.told.push(key);
      out.push({ text: `🎓 ${Math.max(1, Math.round(mins))} minute mein viva: *${v.name}* (${v.ref}) · ${v.course} (${pkTime(v.viva_at)})\nViva khol len: ${await siteUrl()}/admin/lor/${v.id}`, about: [] });
    }
  }
  s.told = s.told.slice(-200);
  return out;
}

/** Keeps which classes a message was about (ids only, the last 200 messages). */
function remember(s: State, msg: string, ids: number[]) {
  s.refs = [...(s.refs ?? []).filter((r) => r.m !== msg), { m: msg, ids: ids.slice(0, 50) }].slice(-200);
}

let running = false;

/** One round: wait for messages (up to ~20 s), answer them, send reminders. Called again and again by the loop. */
/** One round: wait up to `wait` seconds for new messages (20 for the server loop, a few for a per-minute cron). */
export async function agentTick(wait = 20) {
  if (!whatsappReady()) return { ok: false, error: 'WHATSAPP_AGENT_TOKEN is not set.' };
  if (running) return { ok: true, busy: true };
  running = true;
  try {
    const s = await loadState();
    const { messages, next } = await pollUpdates(s.offset, Math.max(0, Math.min(20, Math.round(wait))));
    // The poll held up to 20 s: read the state again, so what the LMS did meanwhile (a link code, a plan confirmed there) stands.
    Object.assign(s, await loadState());
    s.offset = next;
    for (const m of messages) {
      if (s.seen.includes(m.id)) continue;
      s.seen = [...s.seen, m.id].slice(-100);
      let reply: Reply;
      try {
        reply = await handle(s, m);
      } catch (e) {
        console.error('whatsapp agent', e);
        reply = 'Kuch gadbad ho gayi. Aur kuch nahi badla; dobara koshish karen ya LMS istemal karen.';
      }
      if (reply) {
        let text = typeof reply === 'string' ? reply : reply.text;
        const about = typeof reply === 'string' ? null : reply.about;
        // A plan waiting for "yes": say it can be answered with one reaction, and remember which message to watch.
        const asks = !!s.pending && /\*yes\*/.test(text);
        if (asks) text += '\n\nYa isi message par react karen: 👍 = kar do, 👎 = chhor do.';
        const sent = await sendText(m.from, text);
        if (asks && s.pending) s.pending.msgIds = sent.slice(-1);
        if (about?.length) {
          s.recent = about.slice(0, 50);
          for (const id of sent) remember(s, id, about);
        }
      }
    }
    if (s.owner)
      for (const r of await reminders(s)) {
        const asks = !!s.pending?.day && /\*yes\*/.test(r.text);
        const sent = await sendText(s.owner, asks ? `${r.text}\n\nYa isi message par react karen: 👍 = kar do, 👎 = chhor do.` : r.text);
        if (asks && s.pending) s.pending.msgIds = sent.slice(-1);
        if (r.about.length) for (const id of sent) remember(s, id, r.about);
      }
    await saveState(s);
    return { ok: true, handled: messages.length };
  } finally {
    running = false;
  }
}
