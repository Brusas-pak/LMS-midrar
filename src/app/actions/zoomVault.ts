'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { lockVault, setDoorCode, setVaultPassword, unlockVault } from '@/lib/zoomVault';

type R = { ok: true } | { ok: false; error: string };

export async function setZoomPassword(password: string, again: string): Promise<R> {
  const user = await requireUser('admin');
  const r = await setVaultPassword(user, password, again);
  if (r.ok) revalidatePath('/admin/zoom');
  return r;
}

export async function openZoomPage(password: string): Promise<R> {
  const user = await requireUser('admin');
  const r = await unlockVault(user, password);
  if (r.ok) revalidatePath('/admin/zoom');
  return r;
}

export async function lockZoomPage(): Promise<R> {
  await requireUser('admin');
  await lockVault();
  revalidatePath('/admin/zoom');
  return { ok: true };
}

export async function openRoom(password: string): Promise<R> {
  const user = await requireUser('admin');
  if (!user.superAdmin) return { ok: false, error: 'Wrong password.' };
  return unlockVault(user, password, 'room');
}

export async function lockRoom(): Promise<R> {
  await requireUser('admin');
  await lockVault('room');
  return { ok: true };
}

export async function saveDoorCode(code: string, again: string): Promise<R> {
  const user = await requireUser('admin');
  return setDoorCode(user, code, again);
}
