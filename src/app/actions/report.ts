'use server';

import { audit } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { staffCanSeeBatch } from '@/lib/access';
import { hit } from '@/lib/rateLimit';

/** Writes down who downloaded a batch's activity report (it holds student names and emails). */
export async function noteReportExport(batchId: number, kind: string, period: string) {
  const user = await requireUser('admin', 'trainer');
  const id = Math.trunc(Number(batchId));
  if (!Number.isSafeInteger(id) || id <= 0 || !(await staffCanSeeBatch(user, id))) return { ok: false };
  const rl = await hit('reportExport', user.id);
  if (!rl.ok) return { ok: false, error: 'Too many downloads. Try again in a few minutes.' };
  await audit(user.id, 'export', 'batch', id, { report: 'activity', kind: String(kind).slice(0, 40), period: String(period).slice(0, 60) });
  return { ok: true };
}
