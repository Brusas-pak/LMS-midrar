'use server';

import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { isDoorCode, ROOM_PATH } from '@/lib/zoomVault';

/**
 * "Find by ID". Sent as a form post, not in the address, so whatever is typed never lands in browser
 * history or server logs. For everybody it opens the item; for the super admin one secret phrase opens
 * the security room instead. Anyone else typing that phrase just gets "not found".
 */
export async function findGo(form: FormData) {
  const user = await requireUser('admin', 'trainer');
  const q = String(form.get('q') ?? '').trim().slice(0, 100);
  if (q && (await isDoorCode(user, q))) redirect(ROOM_PATH);
  redirect(`/admin/find?q=${encodeURIComponent(/^[a-z]{0,2}-?\s*\d{1,12}$/i.test(q) ? q : '?')}`);
}
