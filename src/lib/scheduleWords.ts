/**
 * Plain words about a proposed schedule, in English or Roman Urdu, for WhatsApp and the schedule page.
 * Pure functions (no database): they only change the proposal, which the admin still confirms.
 *
 *   "Sem 2 ki dono classes Zoom 2 se"            -> both Sem 2 classes on the account named "...2"
 *   "us batch ki classes Office Zoom se aur doosre ki main Zoom se"
 *   "Hadith ki 8 baje wali class zoom 3 se"      -> by subject and time
 *   "line 2 aur 3 zoom 2 se", "baqi main zoom se" -> by line number, the rest
 */
import type { Option, PlanRow } from './scheduleCore';
import { semesterIn, similarity, words as nameWords } from './scheduleParse';

export const YES = /^(yes|y|haan|han|ha|haa|ji|jee|ji haan|jee haan|ok|okay|theek|theek hai|thik|thik hai|done|confirm|kar do|kardo|bana do|banado|chalo|go)$/;
export const NO = /^(no|nahi|nahin|nai|na|mat karo|rehne do|rehnay do|cancel|drop|chhor do|chor do)$/;
export const TODAY = /^(today|aaj|aj|classes|aaj ki classes|aj ki classes|aaj ki class|aaj kya hai|aj kya hai)$/;

const VERB = '(?:skip|hata\\s*do|hatao|hata\\s*den|chhor\\s*do|chor\\s*do|chhoro|choro|mat\\s*banao|nikal\\s*do|remove|leave\\s*out)';

/** "skip 2,3", "2 aur 3 hata do", "line 4 mat banao" -> [2, 3] / [4]; null when it is not that. */
export function skipNumbers(text: string): number[] | null {
  const t = norm(text);
  const m = new RegExp(`^(?:${VERB}\\s+)?(?:lines?\\s+)?((?:\\d{1,2}(?:\\s+(?:aur|or|and))?\\s*)+)(?:\\s+${VERB})?$`).exec(t);
  if (!m || !new RegExp(VERB).test(t)) return null;
  const nums = [...m[1].matchAll(/\d{1,2}/g)].map((x) => Number(x[0]));
  return nums.length ? nums : null;
}

const ORD: Record<string, number> = {
  pehli: 1, pehla: 1, pehle: 1, first: 1, '1st': 1,
  doosri: 2, dusri: 2, doosra: 2, dusra: 2, doosre: 2, dusre: 2, second: 2, '2nd': 2,
  teesri: 3, tisri: 3, teesra: 3, teesre: 3, third: 3, '3rd': 3,
  chothi: 4, chotha: 4, chothe: 4, fourth: 4, '4th': 4,
};
const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };

function norm(s: string) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9#:\u0600-\u06ff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Words that say nothing about which class.
const STOP = new Set(
  ('ki ke ka ko se sy wali wala wale class classes klas zoom id account bana banao banana banani banaen banadein banado karo kar do dein den hai hain he hen ha ' +
    'aur or and is us isi usi ye yeh woh wo batch sem semester baje bje bajay aaj today kay mein men me par pe new nayi sirf only link links meeting ' +
    'use with from by the for on to a an please plz pls ji jee sab dono donon saari sari saare sare tamam all both har every lecture session line lines number no ' +
    'baqi baaki rest others other remaining wali waly walay chahiye chahye honi hone ho hon jo jis jab ab abhi phir also bhi kal subah sham shaam raat rat dopahar dopehar pm am').split(' ')
);

type Mention = { start: number; end: number; acc: Option | null; unknown?: string };

/** Where the text names a Zoom account: "Office Zoom 2", "zoom 2", "doosri zoom", "main zoom". */
function mentions(t: string, accounts: Option[]): Mention[] {
  const out: Mention[] = [];
  const add = (m: Mention) => {
    if (out.some((o) => m.start < o.end && o.start < m.end)) return;
    out.push(m);
  };
  // Whole account names first (longest first).
  for (const a of [...accounts].sort((x, y) => norm(y.label).length - norm(x.label).length)) {
    const l = norm(a.label);
    if (!l) continue;
    let i = t.indexOf(l);
    while (i >= 0) {
      const before = i === 0 || t[i - 1] === ' ';
      const after = i + l.length === t.length || t[i + l.length] === ' ';
      if (before && after) add({ start: i, end: i + l.length, acc: a });
      i = t.indexOf(l, i + 1);
    }
  }
  for (const m of t.matchAll(/\b(?:main|default|primary|asli|pehle wali|purani|office ki main)\s+zoom\b|\bzoom\s+(?:main|default|primary)\b/g))
    add({ start: m.index!, end: m.index! + m[0].length, acc: null });
  const byNumber = (n: number, start: number, end: number, said: string) => {
    const hit = accounts.find((a) => new RegExp(`(^|\\D)${n}(\\D|$)`).test(a.label));
    if (hit) add({ start, end, acc: hit });
    else if (n === 1) add({ start, end, acc: null });
    else add({ start, end, acc: null, unknown: said });
  };
  for (const m of t.matchAll(/\bzoom\s*(?:id|account|no|number|#)?\s*#?\s*(\d{1,2})\b/g)) byNumber(Number(m[1]), m.index!, m.index! + m[0].length, m[0]);
  for (const m of t.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:wali\s+|wala\s+)?zoom\b/g)) byNumber(Number(m[1]), m.index!, m.index! + m[0].length, m[0]);
  for (const m of t.matchAll(/\b(pehli|pehla|first|doosri|dusri|doosra|dusra|second|teesri|tisri|teesra|third|chothi|chotha|fourth)\s+(?:wali\s+|wala\s+)?zoom\b/g))
    byNumber(ORD[m[1]], m.index!, m.index! + m[0].length, m[0]);
  return out.sort((a, b) => a.start - b.start);
}

type Want = { lines: number[]; sem: number | null; batchNo: number | null; batchIdx: number | null; rest: boolean; hour: number[] | null; minute: number | null; names: string[] };

function wants(clause: string): Want {
  let c = ` ${clause} `;
  const w: Want = { lines: [], sem: null, batchNo: null, batchIdx: null, rest: false, hour: null, minute: null, names: [] };
  const cut = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    let m: RegExpExecArray | null;
    while ((m = re.exec(c))) {
      fn(m);
      c = c.slice(0, m.index) + ' ' + c.slice(m.index + m[0].length);
      re.lastIndex = 0;
    }
  };
  cut(/\blines?\s+((?:\d{1,2}(?:\s+(?:aur|or|and))?\s*)+)/, (m) => w.lines.push(...[...m[1].matchAll(/\d{1,2}/g)].map((x) => Number(x[0]))));
  cut(/#\s*(\d{1,2})\b/, (m) => w.lines.push(Number(m[1])));
  cut(/\bsem(?:ester)?\s*(\d{1,2}|iv|vi|v|i{1,3})\b/, (m) => (w.sem = ROMAN[m[1]] ?? Number(m[1])));
  cut(/\b(\d)(?:st|nd|rd|th)?\s+sem(?:ester)?\b/, (m) => (w.sem = Number(m[1])));
  cut(/\b(pehl[aei]|first|doosr[aei]|dusr[aei]|second|teesr[aei]|third|choth[aei]|fourth)\s+sem(?:ester)?\b/, (m) => (w.sem = ORD[m[1]] ?? null));
  cut(/\bbatch\s*(?:no|number)?\s*#?\s*(\d{1,3})\b/, (m) => (w.batchNo = Number(m[1])));
  cut(/\b(is|us|isi|usi|ye|yeh|pehl[aei]|first)\s+batch\b/, () => (w.batchIdx = 0));
  cut(/\b(doosr[aei]|dusr[aei]|second)\s+batch\b/, () => (w.batchIdx = 1));
  cut(/\b(teesr[aei]|third)\s+batch\b/, () => (w.batchIdx = 2));
  cut(/\b(baqi|baaki|baki|rest|others|remaining|doosr[aei]|dusr[aei])\b/, () => (w.rest = true));
  let pm: boolean | null = null;
  if (/\b(subah|morning)\b/.test(c)) pm = false;
  if (/\b(dopahar|dopehar|sham|shaam|raat|rat|evening|night)\b/.test(c)) pm = true;
  cut(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|bje|bajay|oclock|o clock)\b/, (m) => {
    const h = Number(m[1]) % 12;
    w.minute = m[2] ? Number(m[2]) : null;
    if (m[3] === 'am' || pm === false) w.hour = [h];
    else if (m[3] === 'pm' || pm === true) w.hour = [h + 12];
    else w.hour = [h, h + 12];
  });
  w.names = nameWords(c).filter((x) => x.length >= 3 && !STOP.has(x) && !/^\d+$/.test(x));
  return w;
}

const rowText = (r: PlanRow) => `${r.topic} ${r.heading} ${r.batchLabel ?? ''}`;
const nameHit = (word: string, r: PlanRow) => nameWords(rowText(r)).some((x) => x === word || similarity(word, x) >= 0.75);

/** Applies words about Zoom accounts to a proposal. `understood` is false when the text is not about that. */
export function applyWords(text: string, rows: PlanRow[], accounts: Option[]) {
  const t = norm(text).slice(0, 1000);
  const found = mentions(t, accounts);
  if (!found.length || !/\bzoom\b/.test(t) && !found.some((f) => f.acc)) return { understood: false, changed: 0, rows, reply: '' };

  const next = rows.map((r) => ({ ...r }));
  const idx = new Map(next.map((r, i) => [r.key, i + 1]));
  const creating = next.filter((r) => r.on && r.action === 'create');
  const batchOrder = [...new Set(creating.map((r) => r.batchId))];
  const done = new Set<string>();
  const reply: string[] = [];
  let changed = 0;
  let from = 0;

  for (const m of found) {
    const clause = t.slice(from, m.start);
    from = m.end;
    if (m.unknown) {
      reply.push(`I do not know “${m.unknown}”. Zoom accounts: Main${accounts.length ? `, ${accounts.map((a) => a.label).join(', ')}` : ''}.`);
      continue;
    }
    const w = wants(clause);
    // Words that fit no line at all are just talk, not a filter.
    const names = w.names.filter((x) => creating.some((r) => nameHit(x, r)));
    const hits = creating.filter((r) => {
      if (w.rest && done.has(r.key)) return false;
      if (w.lines.length && !w.lines.includes(idx.get(r.key)!)) return false;
      if (w.sem !== null && semesterIn(`${r.heading} ${r.batchLabel ?? ''}`) !== w.sem) return false;
      if (w.batchNo !== null && !new RegExp(`#\\s*0*${w.batchNo}\\b`).test(r.batchLabel ?? '')) return false;
      if (w.batchIdx !== null && batchOrder[w.batchIdx] !== r.batchId) return false;
      if (w.hour) {
        const hh = Number(r.when.slice(11, 13));
        const mm = Number(r.when.slice(14, 16));
        if (!r.when || !w.hour.includes(hh) || (w.minute !== null && w.minute !== mm)) return false;
      }
      return names.every((x) => nameHit(x, r));
    });
    const said = clause.trim() || 'all';
    if (!hits.length) {
      reply.push(`Not sure which class you mean by “${said}”. Use the line number, e.g. “line 2 zoom 2 se”.`);
      continue;
    }
    for (const r of hits) {
      r.account = m.acc?.id ?? null;
      done.add(r.key);
      changed++;
    }
    reply.push(`Line ${hits.map((r) => idx.get(r.key)).join(', ')} → ${m.acc?.label ?? 'Main Zoom'}`);
  }
  return { understood: true, changed, rows: next, reply: reply.join('\n') };
}
