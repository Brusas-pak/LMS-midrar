import crypto from 'node:crypto';
import { agentTick } from '@/lib/whatsappAgent';
import { sendDueReminders } from '@/lib/pushReminders';

export const maxDuration = 60;

/**
 * Called in a loop by scripts/whatsapp-loop.mjs (on the server). Needs the secret header WHATSAPP_LOOP_SECRET;
 * without it set, this route does not exist.
 */
export async function POST(req: Request) {
  const secret = process.env.WHATSAPP_LOOP_SECRET?.trim() ?? '';
  const given = req.headers.get('x-loop-secret') ?? '';
  const a = Buffer.from(crypto.createHash('sha256').update(given).digest('hex'));
  const b = Buffer.from(crypto.createHash('sha256').update(secret).digest('hex'));
  if (secret.length < 24 || !crypto.timingSafeEqual(a, b)) return new Response('Not found', { status: 404 });
  // Timed phone reminders ride on this every-minute tick (they never throw; own loop on the company server).
  // At most 25 s of this minute: slow reminders go on by themselves and must not keep the assistant from answering.
  await Promise.race([sendDueReminders(), new Promise((r) => setTimeout(r, 25_000))]);
  try {
    // ?wait=5 from an outside per-minute cron (cron-job.org stops waiting at 30 s); the server loop sends none.
    const w = Number(new URL(req.url).searchParams.get('wait'));
    return Response.json(await agentTick(Number.isFinite(w) && w >= 0 ? w : 20));
  } catch (e) {
    console.error('whatsapp tick', e);
    const status = (e as { status?: number })?.status;
    return Response.json({ ok: false, error: status ? `WhatsApp answered ${status}` : 'failed' }, { status: 502 });
  }
}
