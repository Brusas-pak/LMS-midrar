import 'server-only';

/**
 * WhatsApp's own "Agents" API (Settings > Agents > your agent > Chat info > API key), free, beta.
 * Docs: WhatsApp Agent Platform Developer Manual, v1 (Aug 2026). Base https://api.whatsapp.com/agent/v1.
 * The agent can talk only to the person who made it, and its chat is NOT end-to-end encrypted,
 * so only schedule details go through it: never a student's number, email or marks. The one name sent is that of a
 * student with a LoR viva today, with the LoR ID and the course (the owner asked for it).
 */
// WHATSAPP_AGENT_BASE is only for testing against a fake WhatsApp on this PC: anything but localhost is ignored.
const BASE = /^http:\/\/(localhost|127\.0\.0\.1):\d+(\/|$)/.test(process.env.WHATSAPP_AGENT_BASE ?? '')
  ? process.env.WHATSAPP_AGENT_BASE!.replace(/\/$/, '')
  : 'https://api.whatsapp.com/agent/v1';

export const whatsappReady = () => Boolean(process.env.WHATSAPP_AGENT_TOKEN?.trim());

function headers() {
  return { Authorization: `Bearer ${process.env.WHATSAPP_AGENT_TOKEN!.trim()}`, 'Content-Type': 'application/json' };
}

/** `context` is set when the admin replies to (tags) one of the assistant's messages. */
export type Inbound = { from: string; id: string; timestamp: string; type: string; text?: { body: string }; reaction?: { message_id?: string; emoji?: string }; context?: { id?: string; message_id?: string; from?: string } };

/** Long-poll for new messages (holds up to `timeout` seconds). 204 = nothing new. */
export async function pollUpdates(offset: number | null, timeout = 20): Promise<{ messages: Inbound[]; next: number | null }> {
  const q = new URLSearchParams({ limit: '50', timeout: String(timeout) });
  if (offset !== null) q.set('offset', String(offset));
  const res = await fetch(`${BASE}/updates?${q}`, { headers: headers(), cache: 'no-store', signal: AbortSignal.timeout((timeout + 10) * 1000) });
  if (res.status === 204) return { messages: [], next: offset };
  if (!res.ok) throw Object.assign(new Error(`WhatsApp updates ${res.status}`), { status: res.status });
  const j = (await res.json()) as { entry?: { changes?: { value?: { messages?: Inbound[] } }[] }[]; next_offset?: number };
  const messages = (j.entry ?? []).flatMap((e) => (e.changes ?? []).flatMap((c) => c.value?.messages ?? []));
  return { messages, next: typeof j.next_offset === 'number' ? j.next_offset : offset };
}

/** Sends text to the agent's owner, in parts if long. One at a time, so the order holds (12 sends a minute at most). Returns the sent message ids. */
export async function sendText(to: string, body: string): Promise<string[]> {
  const parts: string[] = [];
  let rest = body.trim();
  while (rest.length > 3500) {
    const cut = rest.lastIndexOf('\n', 3500) > 1000 ? rest.lastIndexOf('\n', 3500) : 3500;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  const ids: string[] = [];
  for (const p of parts.slice(0, 4)) {
    const res = await fetch(`${BASE}/messages`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: p } }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw Object.assign(new Error(`WhatsApp send ${res.status}`), { status: res.status });
    const j = (await res.json().catch(() => null)) as { messages?: { id?: string }[]; id?: string } | null;
    const id = j?.messages?.[0]?.id ?? j?.id;
    if (typeof id === 'string' && id.length < 200) ids.push(id);
  }
  return ids;
}
