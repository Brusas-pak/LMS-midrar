import { getCurrentUser } from '@/lib/auth';
import { audit } from '@/lib/db';
import { hit, tooMany } from '@/lib/rateLimit';

/** Our Android app closed by itself: it sends the reason on its next start, and the audit log keeps it for the developers. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false }, { status: 401 });
  const v = await hit('appCrash', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  const raw = await request.text().catch(() => '');
  if (raw.length > 24_000) return Response.json({ ok: false }, { status: 413 });
  let text = '';
  try {
    text = String(JSON.parse(raw)?.text ?? '');
  } catch {}
  // Plain text only; long numbers (a meeting, a phone) and tokens never belong in a log.
  text = text.replace(/[^\x20-\x7e\n\t]/g, '').replace(/\d{8,}/g, '#').replace(/[A-Za-z0-9_-]{40,}/g, '#').slice(0, 11_500).trim();
  if (!text) return Response.json({ ok: false }, { status: 400 });
  // From 1.4.8 the app also sends the steps of a class whose small window was used, with nothing wrong.
  const crashed = !/== Error\nNot a crash:[^\n]*$/.test(text);
  await audit(user.id, crashed ? 'crash' : 'app_note', 'app', null, { text });
  return Response.json({ ok: true });
}
