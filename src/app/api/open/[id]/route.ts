import { getCurrentUser } from '@/lib/auth';
import { hit, tooMany } from '@/lib/rateLimit';
import { openableActivity } from '@/lib/access';
import { noteFileView } from '@/lib/fileViews';

/** Opens a link item for people who may see it, and counts it. Only the web address an admin saved, never one from the request. */
export async function GET(_request: Request, ctx: RouteContext<'/api/open/[id]'>) {
  const user = await getCurrentUser();
  if (!user) return new Response('Sign in first.', { status: 401 });
  const v = await hit('fileDownload', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  const item = await openableActivity(user, Number((await ctx.params).id));
  if (!item || item.kind !== 'link' || !item.url || !/^https?:\/\//i.test(item.url)) return new Response('Not found.', { status: 404 });
  if (user.role === 'student') await noteFileView(user.id, Number(item.id));
  return new Response(null, { status: 302, headers: { Location: item.url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
