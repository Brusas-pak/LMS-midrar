import 'server-only';
import crypto from 'node:crypto';
import { audit, query, queryOne } from '@/lib/db';
import { pollUpdates, sendText, whatsappReady, type Inbound } from '@/lib/whatsapp';
import { buildPlan, runPlan, type PlanRow } from '@/lib/scheduleCore';
import { pkTime, todaysClasses } from '@/lib/scheduleToday';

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
  pending: { rows: PlanRow[]; at: number } | null;
  reminded: number[]; // live class ids already reminded
  morningDay: string;
  seen: string[]; // last message ids handled (a poll may repeat)
};

const EMPTY: State = { offset: null, owner: null, adminId: null, linkHash: null, linkUntil: null, linkBy: null, pending: null, reminded: [], morningDay: '', seen: [] };
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export async function loadState(): Promise<State> {
  const r = await queryOne<{ value: Partial<State> }>("SELECT value FROM app_settings WHERE key = 'whatsapp'");
  return { ...EMPTY, ...(r?.value ?? {}) };
}

export async function saveState(s: State, by: number | null = null) {
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('whatsapp', $1::jsonb, $2, now())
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
  '• *yes* — do it   • *no* — drop it   • *skip 2,3* — leave out those lines',
  '• *today* — today\u2019s classes',
].join('\n');

const LABEL: Record<PlanRow['action'], string> = { create: 'New class', update: 'Change time', cancel: 'Cancel class', notice: 'Notice only' };

function describe(rows: PlanRow[]) {
  return rows
    .map((r, i) => {
      const when = r.when ? ` · ${r.when.slice(8, 10)}/${r.when.slice(5, 7)} ${pkTime(new Date(`${r.when}:00+05:00`))}` : '';
      const off = r.on ? '' : ' (left out)';
      const why = r.note && (!r.on || !r.batchId || (!r.subjectId && r.action === 'create')) ? `\n   ⚠ ${r.note}` : '';
      return `${i + 1}. ${LABEL[r.action]}: ${r.heading} · ${r.topic}${when}${r.title ? ` · ${r.title}` : ''}${r.notice ? ' · notice to students' : ''}${off}${why}`;
    })
    .join('\n');
}

async function handle(s: State, m: Inbound): Promise<string | null> {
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

  if (/^(help|menu|\?)$/.test(word)) return HELP;
  if (/^(today|aaj|aj|classes)$/.test(word)) {
    const list = await todaysClasses();
    return list.length ? `Today\u2019s classes:\n${list.map((c) => `• ${pkTime(c.start_at)} · ${c.subject} · ${c.course} · ${c.batch}`).join('\n')}` : 'No class today yet.';
  }
  if (/^(no|nahi|nahin|cancel|drop)$/.test(word)) {
    const had = !!s.pending;
    s.pending = null;
    return had ? 'Dropped. Nothing was changed.' : 'Nothing is waiting.';
  }
  const skip = /^skip\s+([\d,\s]+)$/.exec(word);
  if (skip) {
    if (!s.pending) return 'Nothing is waiting.';
    for (const n of skip[1].split(/[,\s]+/).map(Number)) if (s.pending.rows[n - 1]) s.pending.rows[n - 1].on = false;
    return `${describe(s.pending.rows)}\n\nReply *yes* to do the rest, *no* to drop.`;
  }
  if (/^(yes|y|haan|han|ha|ok|okay|confirm|done)$/.test(word)) {
    if (!s.pending) return 'Nothing is waiting. Paste a schedule first.';
    if (!s.adminId) return 'Link again from System settings.';
    const rows = s.pending.rows;
    s.pending = null;
    const res = await runPlan(s.adminId, rows);
    if (!res.ok) return res.error;
    if (!res.done.length) return 'Nothing to do.';
    const byKey = new Map(rows.map((r, i) => [r.key, i + 1]));
    return res.done.map((d) => `${d.ok ? '✅' : '❌'} ${byKey.get(d.key)}. ${d.text}`).join('\n');
  }

  const plan = await buildPlan(text);
  if (!plan.ok) return `${plan.error}\n\n${HELP}`;
  // Over WhatsApp nothing can be picked from a list, so a line with a missing batch or subject is left out.
  for (const r of plan.rows) if (!r.batchId || (r.action === 'create' && (!r.subjectId || !r.when))) r.on = false;
  s.pending = { rows: plan.rows, at: Date.now() };
  return `I read this:\n${describe(plan.rows)}\n\nReply *yes* to do it, *skip 2* to leave a line out, *no* to drop. (Fix the lines marked ⚠ in the LMS: Daily schedule.)`;
}

async function reminders(s: State): Promise<string[]> {
  const out: string[] = [];
  const list = await todaysClasses();
  if (s.morningDay !== today() && hourPk() >= 8) {
    s.morningDay = today();
    out.push(
      list.length
        ? `Good morning. Today\u2019s classes:\n${list.map((c) => `• ${pkTime(c.start_at)} · ${c.subject} · ${c.course}`).join('\n')}\n\nPaste the schedule here if anything is missing.`
        : 'Good morning. No class is made for today yet: paste today\u2019s schedule here.'
    );
  }
  const now = Date.now();
  for (const c of list) {
    const mins = (new Date(c.start_at).getTime() - now) / 60_000;
    if (mins > 0 && mins <= 46 && !s.reminded.includes(Number(c.id))) {
      s.reminded.push(Number(c.id));
      out.push(`⏰ In ${Math.round(mins)} min: ${c.subject} · ${c.course} · ${c.batch} (${pkTime(c.start_at)})`);
    }
  }
  s.reminded = s.reminded.slice(-200);
  return out;
}

let running = false;

/** One round: wait for messages (up to ~20 s), answer them, send reminders. Called again and again by the loop. */
export async function agentTick() {
  if (!whatsappReady()) return { ok: false, error: 'WHATSAPP_AGENT_TOKEN is not set.' };
  if (running) return { ok: true, busy: true };
  running = true;
  try {
    const s = await loadState();
    const { messages, next } = await pollUpdates(s.offset, 20);
    // The poll held up to 20 s: read the state again so a link code made meanwhile is not lost.
    const fresh = await loadState();
    Object.assign(s, { linkHash: fresh.linkHash, linkUntil: fresh.linkUntil, linkBy: fresh.linkBy, owner: fresh.owner, adminId: fresh.adminId });
    s.offset = next;
    for (const m of messages) {
      if (s.seen.includes(m.id)) continue;
      s.seen = [...s.seen, m.id].slice(-100);
      let reply: string | null;
      try {
        reply = await handle(s, m);
      } catch (e) {
        console.error('whatsapp agent', e);
        reply = 'Something went wrong. Nothing more was changed; try again or use the LMS.';
      }
      if (reply) await sendText(m.from, reply);
    }
    if (s.owner) for (const r of await reminders(s)) await sendText(s.owner, r);
    await saveState(s);
    return { ok: true, handled: messages.length };
  } finally {
    running = false;
  }
}
