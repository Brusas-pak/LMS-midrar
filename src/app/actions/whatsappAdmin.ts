'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { newLinkCode, unlink } from '@/lib/whatsappAgent';
import { whatsappReady } from '@/lib/whatsapp';

/** A one-time code to link the admin's WhatsApp agent (shown once, valid 15 minutes). */
export async function makeWhatsappCode(): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const admin = await requireUser('admin');
  if (!whatsappReady()) return { ok: false, error: 'Put the agent key in WHATSAPP_AGENT_TOKEN on the server first.' };
  return { ok: true, code: await newLinkCode(admin.id) };
}

export async function unlinkWhatsapp(): Promise<{ ok: true }> {
  const admin = await requireUser('admin');
  await unlink(admin.id);
  revalidatePath('/admin/settings');
  return { ok: true };
}
