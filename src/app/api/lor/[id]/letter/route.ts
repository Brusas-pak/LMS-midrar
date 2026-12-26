import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { letterForStaff, makeLetter, takeLetter } from '@/lib/lorLetters';

const MAX = 4 * 1024 * 1024;
const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status, headers: { 'Cache-Control': 'no-store' } });
const idOf = async (ctx: { params: Promise<{ id: string }> }) => {
  const id = Number((await ctx.params).id);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
};
const pdf = (bytes: Uint8Array, ref: string, how: 'inline' | 'attachment') =>
  new Response(bytes as unknown as BodyInit, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Length': String(bytes.length),
      'Content-Disposition': `${how}; filename="${ref.replace(/[^\w-]/g, '')}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });

/** The office saves the finished letter (form data: the details and `file`, the drawn letter as JPEG). */
export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') return fail(403, 'Only the office can make letters.');
  const v = await hit('lorOffice', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  const id = await idOf(ctx);
  if (!id) return fail(404, 'Request not found.');
  if (Number(request.headers.get('content-length') || 0) > MAX) return fail(413, 'The letter picture is too large.');
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!form || !(file instanceof File) || !file.size || file.size > MAX) return fail(400, 'The letter picture did not arrive. Try again.');
  const t = (k: string) => String(form.get(k) ?? '');
  try {
    const r = await makeLetter(
      user.id, id,
      { nameOn: t('nameOn'), courseOn: t('courseOn'), issueDate: t('issueDate'), attendance: t('attendance'), marks: t('marks'), grade: t('grade'), signerId: Number(t('signerId')) || null },
      new Uint8Array(await file.arrayBuffer())
    );
    if (!r.ok) return fail(409, r.error ?? 'Could not save.');
  } catch (e) {
    console.error('LoR letter not saved', e);
    return fail(500, 'The letter was not saved. Try again in a moment.');
  }
  for (const p of ['/admin/lor', `/admin/lor/${id}`, '/dashboard/lor', '/dashboard', '/admin']) revalidatePath(p);
  return Response.json({ ok: true });
}

/** The office opens the finished letter. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  const id = await idOf(ctx);
  if (!user || user.role !== 'admin' || !id) return new Response('Not found.', { status: 404 });
  const l = await letterForStaff(user.id, id);
  return l ? pdf(l.bytes, l.ref, 'inline') : new Response('Not found.', { status: 404 });
}

/** The student downloads their own letter; each call uses one download (so it is a POST, never a plain link). */
export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'student') return fail(403, 'Sign in as the student first.');
  const v = await hit('lorDownload', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  const id = await idOf(ctx);
  if (!id) return fail(404, 'Letter not found.');
  try {
    const l = await takeLetter(user.id, id);
    if (l === 'none') return fail(404, 'Your letter is not ready yet.');
    if (l === 'used') return fail(403, 'You have already downloaded this letter. Ask us in the help center for another copy.');
    revalidatePath('/dashboard/lor');
    revalidatePath('/dashboard');
    return pdf(l.bytes, l.ref, 'attachment');
  } catch (e) {
    console.error('LoR letter not sent', e);
    return fail(502, 'The letter could not be opened. Your download is not used up; try again in a moment.');
  }
}
