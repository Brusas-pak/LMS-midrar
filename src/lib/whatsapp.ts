import 'server-only';

/**
 * WhatsApp's own "Agents" API (Settings > Agents > your agent > Chat info > API key), free, beta.
 * Docs: WhatsApp Agent Platform Developer Manual, v1 (Aug 2026). Base https://api.whatsapp.com/agent/v1.
 * The agent can talk only to the person who made it, and its chat is NOT end-to-end encrypted,
 * so only schedule details go through it: never a student's name, number or marks.
 */
const BASE = 'https://api.whatsapp.com/agent/v1';

export const whatsappReady = () => Boolean(process.env.WHATSAPP_AGENT_TOKEN?.trim());

function headers() {
  return { Authorization: `Bearer ${process.env.WHATSAPP_AGENT_TOKEN!.trim()}`, 'Content-Type': 'application/json' };
}

export type Inbound = { from: string; id: string; timestamp: string; type: string; text?: { body: string } };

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

/** Sends text to the agent's owner, in parts if long. One at a time, so the order holds (12 sends a minute at most). */
export async function sendText(to: string, body: string) {
  const parts: string[] = [];
  let rest = body.trim();
  while (rest.length > 3500) {
    const cut = rest.lastIndexOf('\n', 3500) > 1000 ? rest.lastIndexOf('\n', 3500) : 3500;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  for (const p of parts.slice(0, 4)) {
    const res = await fetch(`${BASE}/messages`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: p } }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw Object.assign(new Error(`WhatsApp send ${res.status}`), { status: res.status });
  }
}
