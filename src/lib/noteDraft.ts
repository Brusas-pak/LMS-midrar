'use client';

/**
 * Class notes in the browser. What is typed is kept on this device at once and leaves it only when the server has it,
 * so no internet, a closed app or a flat battery loses nothing. Each draft carries its writer's id.
 */
export type Draft = { /** the text both sides had last */ base: string; body: string; rev: number };
export const NOTE_MAX = 20_000;

const key = (me: number, id: number) => `lms.note.${me}.${id}`;

export function readDraft(me: number, id: number): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(key(me, id)) || 'null');
    return d && typeof d.body === 'string' && typeof d.base === 'string' && Number.isSafeInteger(d.rev) ? d : null;
  } catch {
    return null;
  }
}
export function keepDraft(me: number, id: number, d: Draft | null) {
  try {
    if (d) localStorage.setItem(key(me, id), JSON.stringify(d));
    else localStorage.removeItem(key(me, id));
    return true;
  } catch {
    return false; // no storage: the server copy is the only one
  }
}

/** Both texts together when the notes were also written on another device: nothing is thrown away. */
export function join(server: string, d: Draft): string {
  if (!d.body || server.includes(d.body)) return server;
  if (d.body.includes(server)) return d.body;
  const added = d.body.startsWith(d.base) ? d.body.slice(d.base.length).trim() : d.body;
  return added ? `${server.trimEnd()}\n${added}`.slice(0, NOTE_MAX) : server;
}

export type Sent = { state: 'saved' | 'offline' | 'wait' | 'gone'; draft: Draft };

/** Sends a draft; `wait` = the server is busy or full of our requests, `gone` = not this person's class any more. */
export async function sendDraft(me: number, id: number, d: Draft, keepalive = false): Promise<Sent> {
  let now = d;
  for (let i = 0; i < 3; i++) {
    let r: Response;
    try {
      r = await fetch(`/api/live/${id}/notes`, { method: 'PUT', keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ me, body: now.body, rev: now.rev }) });
    } catch {
      return { state: 'offline', draft: now };
    }
    if (r.status === 429 || r.status >= 500) return { state: 'wait', draft: now };
    const a = await r.json().catch(() => null);
    if (!r.ok || !a || typeof a.body !== 'string') return { state: 'gone', draft: now };
    if (a.ok) return { state: 'saved', draft: { base: a.body, body: now.body, rev: a.rev } };
    now = { base: a.body, body: join(a.body, now), rev: a.rev };
  }
  return { state: 'wait', draft: now };
}

/** The class whose notes are open on the screen: it saves itself. */
let writing = 0;
export const setWriting = (id: number) => void (writing = id);

/** Sends what is still only on this device (written without internet, in a class that is closed now). */
export async function sendWaiting(me: number) {
  let ids: number[] = [];
  try {
    ids = Object.keys(localStorage).filter((k) => k.startsWith(`lms.note.${me}.`)).map((k) => Number(k.split('.')[3])).filter((n) => n > 0);
  } catch {}
  for (const id of ids) {
    const d = readDraft(me, id);
    if (!d || id === writing) continue;
    const r = await sendDraft(me, id, d);
    if (r.state === 'offline' || r.state === 'wait') return;
    // Unchanged meanwhile? Then the server has it all. A refused one stays here: never throw words away.
    if (r.state === 'saved' && readDraft(me, id)?.body === d.body) keepDraft(me, id, null);
  }
}
