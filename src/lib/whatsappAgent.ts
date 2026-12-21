import 'server-only';
import crypto from 'node:crypto';
import { audit, query, queryOne } from '@/lib/db';
import { pollUpdates, sendText, whatsappReady, type Inbound } from '@/lib/whatsapp';
import { buildPlan, runPlan, type Option, type PlanRow } from '@/lib/scheduleCore';
import { applyWords, NO, skipNumbers, TODAY, YES } from '@/lib/scheduleWords';
import { pkTime, todaysClasses } from '@/lib/scheduleToday';
import { newWhen, onlyNumbers, parseCommand, pickClasses, retitle, type ClassItem, type Command } from '@/lib/agentCommands';

/**
 * The office's WhatsApp assistant. It works for one LMS admin only:
 *  - linked with a one-time code made in System settings (expires in 15 minutes);
 *  - every change is proposed first and done only after the admin replies "yes";
 *  - a proposal expires after 30 minutes;
 *  - reminders: today's classes each morning, and each class 45 minutes before it starts.
 */
type State = {
  offset: number | null;
  owner: string | null; // "user:<id>" of the linked WhatsApp account
  adminId: number | null; // the LMS admin it acts as
  linkHash: string | null; // sha256 of the one-time link code
  linkUntil: number | null;
  linkBy: number | null;
  pending: { rows: PlanRow[]; at: number; accounts?: Option[]; choose?: boolean; src?: string } | null;
  refs: { m: string; ids: number[] }[]; // which classes each message was about, for replies ("ye wala delete kar do")
  recent: number[]; // the classes the last answer was about
  reminded: number[]; // live class ids already reminded
  morningDay: string;
  seen: string[]; // last message ids handled (a poll may repeat)
};

const EMPTY: State = { offset: null, owner: null, adminId: null, linkHash: null, linkUntil: null, linkBy: null, pending: null, refs: [], recent: [], reminded: [], morningDay: '', seen: [] };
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
const hourPk = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));

const HELP = [
  'Al Midrar LMS assistant',
  '• Paste the office schedule message: I show what I will do, you reply *yes*.',
  '• *yes* / *theek hai* — do it   • *no* / *rehne do* — drop it   • *skip 2,3* / *2 hata do* — leave out lines',
  '• Zoom per class in your words: *Sem 2 ki dono classes Zoom 2 se, baqi main Zoom se* / *line 3 zoom 2 se*',
  '• Change a class in your words, or reply to my message about it: *Hadith ki 8 baje wali class cancel* / *ye wala link delete kar do* / *Tafseer ka time saade 8 kar do* / *aaj wali class 30 min late kar do*',
  '• *today* / *aaj* — today\u2019s classes',
].join('\n');

const LABEL: Record<PlanRow['action'], string> = { create: 'New class', update: 'Change time', cancel: 'Cancel class', notice: 'Notice only' };

function describe(rows: PlanRow[], accounts: Option[] = []) {
  return rows
    .map((r, i) => {
      const zoom = r.action === 'create' ? ` · Zoom: ${accounts.find((a) => a.id === r.account)?.label ?? 'Main'}` : '';
      const when = r.when ? ` · ${r.when.slice(8, 10)}/${r.when.slice(5, 7)} ${pkTime(new Date(`${r.when}:00+05:00`))}` : '';
      const off = r.on ? '' : ' (left out)';
      const was = r.action === 'update' && r.existingLabel ? ` (was ${r.existingLabel})` : '';
      const why = r.note && (!r.on || !r.batchId || (!r.subjectId && r.action === 'create')) ? `\n   ⚠ ${r.note}` : '';
      return `${i + 1}. ${LABEL[r.action]}: ${r.batchLabel || r.heading} · ${r.topic}${when}${was}${zoom}${r.notify ? ' · students reminded' : ''}${off}${why}`;
    })
    .join('\n');
}

type Reply = string | { text: string; about: number[] } | null;

/** Upcoming live classes (and those that started in the last 3 hours) that an order can be about. */
async function upcoming() {
  const rows = await query<{ id: string; title: string; start_at: Date | string; duration_min: number; subject_id: string; subject: string; batch_id: string; batch: string; course: string }>(
    `SELECT a.id, a.title, l.start_at, l.duration_min, s.id AS subject_id, s.title AS subject, b.id AS batch_id, b.title AS batch, c.title AS course
       FROM live_classes l
       JOIN activities a ON a.id = l.activity_id AND NOT a.archived AND a.kind = 'live'
       JOIN sections x ON x.id = a.section_id AND NOT x.archived
       JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
       JOIN batches b ON b.id = s.batch_id AND NOT b.archived
       JOIN courses c ON c.id = b.course_id
      WHERE NOT l.zoom_deleted AND l.start_at > now() - interval '3 hours' AND l.start_at < now() + interval '30 days'
      ORDER BY l.start_at LIMIT 300`
  );
  const local = (d: Date | string) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date(d))
        .map((x) => [x.type, x.value])
    );
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  };
  return rows.map((r) => ({ ...r, when: local(r.start_at), text: `${r.subject} ${r.course} ${r.batch} ${r.title}` }));
}

/** An order about classes that exist: proposes the change; the admin still replies "yes". */
async function command(s: State, c: Command, replied: number[] | null, src: string): Promise<Reply> {
  const list = await upcoming();
  const items: ClassItem[] = list.map((x) => ({ id: Number(x.id), when: x.when, text: x.text }));
  const pick = pickClasses(c, items, today(), replied, s.recent);
  if (!pick.ok) return pick.error;
  const rows: PlanRow[] = [];
  for (const h of pick.hits) {
    const x = list.find((y) => Number(y.id) === h.id)!;
    const label = `${x.course} · ${x.batch}`;
    const when = c.verb === 'move' ? newWhen(c, x.when, today()) : x.when;
    if (!when) return c.newTime || c.shiftMin || c.newDay !== null ? 'That is the same time it already has.' : 'Say the new time, e.g. *9 baje kar do* or *30 min late kar do*.';
    rows.push({
      key: `c${h.id}`,
      action: c.verb === 'move' ? 'update' : 'cancel',
      on: !pick.unsure,
      heading: label,
      topic: x.subject,
      instructor: '',
      batchId: Number(x.batch_id),
      batchLabel: label,
      subjectId: Number(x.subject_id),
      msgKind: c.verb === 'move' ? 'revised' : 'cancelled',
      existingId: h.id,
      existingLabel: `${x.when.slice(8, 10)}/${x.when.slice(5, 7)} ${pkTime(x.start_at)}`,
      title: c.verb === 'move' ? retitle(x.title, when) : x.title,
      when,
      minutes: Number(x.duration_min) || 60,
      record: false,
      autoAdd: false,
      account: null,
      notify: c.notify,
      notice: '',
      note: '',
    });
  }
  s.pending = { rows, at: Date.now(), choose: pick.unsure, src };
  const ids = pick.hits.map((h) => h.id);
  if (pick.unsure) {
    return {
      text: `I found ${rows.length} classes:\n${describe(rows)}\n\nWhich one? Reply *sirf 1*, *1 aur 2*, or *dono* / *sab*. *no* to drop.`,
      about: ids,
    };
  }
  return { text: `I will do this:\n${describe(rows)}\n\nReply *yes* to do it, *no* to drop.${c.notify ? ' Say *students ko mat batao* to skip the reminder.' : ''}`, about: ids };
}

async function handle(s: State, m: Inbound): Promise<Reply> {
  const text = (m.text?.body ?? '').trim().slice(0, 40_000);
  if (m.type !== 'text' || !text) return s.owner === m.from ? 'Send text only, please.' : null;

  // Not linked yet: only the one-time code is accepted.
  if (!s.owner || s.owner !== m.from) {
    if (s.owner) return null; // someone else: say nothing
    const code = /^(?:link\s*)?(\d{6})$/i.exec(text)?.[1];
    if (code && s.linkHash && s.linkUntil && Date.now() < s.linkUntil && crypto.timingSafeEqual(Buffer.from(sha(code)), Buffer.from(s.linkHash))) {
      Object.assign(s, { owner: m.from, adminId: s.linkBy, linkHash: null, linkUntil: null });
      await audit(s.adminId, 'update', 'setting', null, { whatsapp: 'linked' });
      return `Linked. ✅\n\n${HELP}`;
    }
    return 'Not linked. Open the LMS > System settings > WhatsApp assistant, make a link code and send it here.';
  }

  const word = text.toLowerCase().replace(/[.!]+$/, '');
  if (s.pending && Date.now() - s.pending.at > 30 * 60_000) s.pending = null;

  // A reply to one of the assistant's messages (or to the admin's own schedule message): that message's classes.
  const quoted = m.context?.id ?? m.context?.message_id;
  const replied = quoted ? s.refs.find((r) => r.m === String(quoted))?.ids ?? null : null;
  const short = text.length <= 300 && !/topic\s*:|notification|time\s*table|kindly\s+note|assalam|السلام/i.test(text);
  if (quoted && short) {
    const c = parseCommand(text);
    if (c) {
      if (!replied) return 'I do not know which class that message is about. Name the class, e.g. *Hadith ki 8 baje wali class cancel*.';
      return command(s, c, replied, m.id);
    }
  }

  if (/^(help|menu|\?)$/.test(word)) return HELP;
  if (TODAY.test(word)) {
    const list = await todaysClasses();
    return list.length
      ? { text: `Today\u2019s classes:\n${list.map((c) => `• ${pkTime(c.start_at)} · ${c.subject} · ${c.course} · ${c.batch}`).join('\n')}\n\nReply to this with e.g. *Hadith wali cancel* or *8 baje wali 9 baje kar do*.`, about: list.map((c) => Number(c.id)) }
      : 'No class today yet.';
  }
  if (NO.test(word)) {
    const had = !!s.pending;
    s.pending = null;
    return had ? 'Dropped. Nothing was changed.' : 'Nothing is waiting.';
  }
  const skip = skipNumbers(word);
  if (skip) {
    if (!s.pending) return 'Nothing is waiting.';
    for (const n of skip) if (s.pending.rows[n - 1]) s.pending.rows[n - 1].on = false;
    return `${describe(s.pending.rows, s.pending.accounts)}\n\nReply *yes* to do the rest, *no* to drop.`;
  }
  if (s.pending?.choose) {
    const all = /^(dono|donon|sab|saari|sari|all|both|dono classes|sab classes)$/.test(word);
    const nums = all ? s.pending.rows.map((_, i) => i + 1) : onlyNumbers(word);
    if (nums) {
      s.pending.rows.forEach((r, i) => (r.on = nums.includes(i + 1)));
      s.pending.choose = false;
      s.pending.at = Date.now();
      return `${describe(s.pending.rows)}\n\nReply *yes* to do it, *no* to drop.`;
    }
  }
  if (s.pending && /\b(students?|bachon|bachchon|talaba)\s+(?:ko\s+)?(?:mat|na|nahi|nhi)\s+(?:batao|bataen|bataein|bhejo|batana)\b|^(no reminder|without reminder|reminder mat bhejo)$/.test(word)) {
    for (const r of s.pending.rows) r.notify = false;
    return `${describe(s.pending.rows, s.pending.accounts)}\n\nNo reminder for students. Reply *yes* to do it, *no* to drop.`;
  }
  if (YES.test(word)) {
    if (!s.pending) return 'Nothing is waiting. Paste a schedule first.';
    if (s.pending.choose) return 'First say which class: *sirf 1*, *1 aur 2*, or *dono*.';
    if (!s.adminId) return 'Link again from System settings.';
    const rows = s.pending.rows;
    const src = s.pending.src;
    s.pending = null;
    const res = await runPlan(s.adminId, rows, 'whatsapp');
    if (!res.ok) return res.error;
    if (!res.done.length) return 'Nothing to do.';
    const byKey = new Map(rows.map((r, i) => [r.key, i + 1]));
    // Say where each class went: batch, subject and time, so the office can find it in the LMS.
    const where = new Map(rows.map((r) => [r.key, [r.batchLabel || r.heading, r.topic, r.when ? r.when.replace('T', ' ') : ''].filter(Boolean).join(' · ')]));
    const about = res.done.filter((d) => d.ok && d.id).map((d) => d.id!);
    if (src && about.length) remember(s, src, about);
    return {
      text: `${res.done.map((d) => `${d.ok ? '✅' : '❌'} ${byKey.get(d.key)}. ${d.text}\n   ${where.get(d.key) ?? ''}`).join('\n')}\n\nSee it in the LMS: Daily schedule, or the batch page. To change a class later, reply to this message, e.g. *time 9 kar do* or *delete kar do*.`,
      about,
    };
  }

  // Words about a waiting proposal ("Sem 2 ki dono classes Zoom 2 se"), unless this is a new schedule message.
  if (s.pending && !/topic\s*:|notification|time\s*table|kindly\s+note|assalam|السلام/i.test(text)) {
    const w = applyWords(text, s.pending.rows, s.pending.accounts ?? []);
    if (w.understood) {
      s.pending.rows = w.rows;
      s.pending.at = Date.now();
      return `${w.reply}\n\n${describe(w.rows, s.pending.accounts)}\n\nReply *yes* to do it, *no* to drop.`;
    }
  }

  // An order about classes that exist: "Hadith ki 8 baje wali class cancel", "ye wala time 9 kar do".
  if (short) {
    const c = parseCommand(text);
    if (c) return command(s, c, null, m.id);
  }

  const plan = await buildPlan(text);
  if (!plan.ok) return `${plan.error}\n\n${HELP}`;
  // Over WhatsApp nothing can be picked from a list, so a line with a missing batch or subject is left out.
  for (const r of plan.rows) if (!r.batchId || (r.action === 'create' && (!r.subjectId || !r.when))) r.on = false;
  s.pending = { rows: plan.rows, at: Date.now(), accounts: plan.accounts, src: m.id };
  const warned = describe(plan.rows, plan.accounts).includes('⚠');
  return `I read this:\n${describe(plan.rows, plan.accounts)}\n\nReply *yes* to do it, *skip 2* to leave a line out, *no* to drop. Choose Zoom in your words, e.g. *line 2 zoom 2 se*.${warned ? '\n⚠ = I could not find the batch, subject or time for that line: fix it in the LMS (Daily schedule) or skip it.' : ''}`;
}

async function reminders(s: State): Promise<{ text: string; about: number[] }[]> {
  const out: { text: string; about: number[] }[] = [];
  const list = await todaysClasses();
  if (s.morningDay !== today() && hourPk() >= 8) {
    s.morningDay = today();
    out.push({
      text: list.length
        ? `Good morning. Today\u2019s classes:\n${list.map((c) => `• ${pkTime(c.start_at)} · ${c.subject} · ${c.course}`).join('\n')}\n\nPaste the schedule here if anything is missing.`
        : 'Good morning. No class is made for today yet: paste today\u2019s schedule here.',
      about: list.map((c) => Number(c.id)),
    });
  }
  const now = Date.now();
  for (const c of list) {
    const mins = (new Date(c.start_at).getTime() - now) / 60_000;
    if (mins > 0 && mins <= 46 && !s.reminded.includes(Number(c.id))) {
      s.reminded.push(Number(c.id));
      out.push({ text: `⏰ In ${Math.round(mins)} min: ${c.subject} · ${c.course} · ${c.batch} (${pkTime(c.start_at)})`, about: [Number(c.id)] });
    }
  }
  s.reminded = s.reminded.slice(-200);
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
    // The poll held up to 20 s: read the state again so a link code made meanwhile is not lost.
    const fresh = await loadState();
    Object.assign(s, { linkHash: fresh.linkHash, linkUntil: fresh.linkUntil, linkBy: fresh.linkBy, owner: fresh.owner, adminId: fresh.adminId });
    s.offset = next;
    for (const m of messages) {
      if (s.seen.includes(m.id)) continue;
      s.seen = [...s.seen, m.id].slice(-100);
      let reply: Reply;
      try {
        reply = await handle(s, m);
      } catch (e) {
        console.error('whatsapp agent', e);
        reply = 'Something went wrong. Nothing more was changed; try again or use the LMS.';
      }
      if (reply) {
        const text = typeof reply === 'string' ? reply : reply.text;
        const about = typeof reply === 'string' ? null : reply.about;
        const sent = await sendText(m.from, text);
        if (about?.length) {
          s.recent = about.slice(0, 50);
          for (const id of sent) remember(s, id, about);
        }
      }
    }
    if (s.owner)
      for (const r of await reminders(s)) {
        const sent = await sendText(s.owner, r.text);
        if (r.about.length) for (const id of sent) remember(s, id, r.about);
      }
    await saveState(s);
    return { ok: true, handled: messages.length };
  } finally {
    running = false;
  }
}
