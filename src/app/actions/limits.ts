'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { setLoginDeviceLimit } from '@/lib/limits';

/** Super admin only: how many devices a student may be signed in on at once. */
export async function saveLoginLimit(n: number): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser('admin');
  if (!user.superAdmin) return { ok: false, error: 'Only the super admin can change this.' };
  const v = Math.trunc(Number(n));
  if (!(v >= 1 && v <= 5)) return { ok: false, error: 'Choose 1 to 5.' };
  await setLoginDeviceLimit(user.id, v);
  revalidatePath('/admin/settings');
  return { ok: true };
}
