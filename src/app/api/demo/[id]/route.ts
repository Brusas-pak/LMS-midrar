import type { NextRequest } from 'next/server';
import { publicDemoFile } from '@/lib/demo';
import { clientIp, hit, tooMany } from '@/lib/rateLimit';
import { serveFile } from '@/lib/serveFile';

/** A demo lesson, open to visitors. Only items an admin marked as demo; always shown in the page, never as a download. */
export async function GET(request: NextRequest, ctx: RouteContext<'/api/demo/[id]'>) {
  const v = await hit('demoFile', (await clientIp()) ?? 'all');
  if (!v.ok) return tooMany(v.retryAfter);
  const item = await publicDemoFile(Number((await ctx.params).id));
  if (!item) return new Response('Not found.', { status: 404 });
  return serveFile(request, item);
}
