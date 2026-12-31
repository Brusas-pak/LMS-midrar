import { getCurrentUser } from '@/lib/auth';
import { NOTE_MAX, noteFor, saveNote } from '@/lib/classNotes';
import { hit, tooMany } from '@/lib/rateLimit';

/** A student's own notes of one live class: GET reads them, PUT { body, rev } saves them. Always the signed-in student's. */
async function me(ctx: RouteContext<'/api/live/[id]/notes'>) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false }, { status: 401 });
  if (user.role !== 'student') return Response.json({ ok: false }, { status: 403 });
  const v = await hit('classNote', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ ok: false }, { status: 404 });
  return { user, id };
}
const HEAD = { headers: { 'Cache-Control': 'private, no-store' } };

export async function GET(_: Request, ctx: RouteContext<'/api/live/[id]/notes'>) {
  const m = await me(ctx);
  if (m instanceof Response) return m;
  const row = await noteFor(m.user.id, m.id);
  return row ? Response.json({ ok: true, me: m.user.id, ...row }, HEAD) : Response.json({ ok: false }, { status: 404 });
}

export async function PUT(request: Request, ctx: RouteContext<'/api/live/[id]/notes'>) {
  // JSON only: a form on another website cannot send that.
  if (!request.headers.get('content-type')?.startsWith('application/json')) return Response.json({ ok: false }, { status: 415 });
  const m = await me(ctx);
  if (m instanceof Response) return m;
  if (Number(request.headers.get('content-length') || 0) > NOTE_MAX * 8) return Response.json({ ok: false }, { status: 413 });
  let v: { body?: unknown; rev?: unknown; me?: unknown };
  try {
    v = JSON.parse(await request.text());
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  if (typeof v?.body !== 'string' || !Number.isSafeInteger(v.rev) || Number(v.rev) < 0) return Response.json({ ok: false }, { status: 400 });
  // Text kept on a phone two people sign in on: it is only saved for the person who wrote it.
  if (v.me !== m.user.id) return Response.json({ ok: false, other: true }, { status: 409 });
  const body = v.body.replace(/\0/g, '');
  if (body.length > NOTE_MAX) return Response.json({ ok: false, long: true }, { status: 413 });
  const r = await saveNote(m.user.id, m.id, body, Number(v.rev));
  return r ? Response.json({ ok: r.saved, ...r.row }, HEAD) : Response.json({ ok: false }, { status: 404 });
}
