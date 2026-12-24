'use server';

import { revalidatePath } from 'next/cache';
import { audit, query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import type { ActionResult } from './courses';

export type HomeStat = { key: string; label: string; value: number; suffix: string; visible: boolean };

const SUFFIX = /^(K|M)?\+?$/;

/** Admin: the headline numbers on the home page. Only the existing rows can change; none are added or removed. */
export async function saveHomeStats(rows: HomeStat[]): Promise<ActionResult> {
  const admin = await requireUser('admin');
  // The home page numbers are fixed now (the owner's choice, 2026-12-24): the Numbers tab was removed and nothing changes them.
  if (process.env.HOME_STATS_EDITABLE !== '1') return { ok: false, error: 'The home page numbers are fixed.' };
  if (!Array.isArray(rows) || rows.length > 10) return { ok: false, error: 'Nothing to save.' };
  const known = new Set((await query<{ key: string }>('SELECT key FROM home_stats')).map((r) => r.key));
  const clean: HomeStat[] = [];
  for (const r of rows) {
    const key = String(r?.key ?? '');
    if (!known.has(key)) return { ok: false, error: 'Unknown number.' };
    const label = String(r.label ?? '').trim().replace(/\s+/g, ' ');
    if (!label || label.length > 40) return { ok: false, error: 'Each name needs 1 to 40 characters.' };
    const value = Number(r.value);
    if (!Number.isInteger(value) || value < 0 || value > 1_000_000_000) return { ok: false, error: `“${label}”: write a whole number.` };
    const suffix = String(r.suffix ?? '').trim().toUpperCase();
    if (!SUFFIX.test(suffix)) return { ok: false, error: `“${label}”: the ending can be +, K+ or M+.` };
    clean.push({ key, label, value, suffix, visible: r.visible !== false });
  }
  for (const r of clean) {
    await query('UPDATE home_stats SET label = $2, value = $3, suffix = $4, visible = $5, updated_at = now() WHERE key = $1', [
      r.key, r.label, r.value, r.suffix, r.visible,
    ]);
  }
  await audit(admin.id, 'update', 'home_stats', 0, Object.fromEntries(clean.map((r) => [r.key, `${r.value}${r.suffix}${r.visible ? '' : ' (hidden)'}`])));
  revalidatePath('/');
  revalidatePath('/admin/website');
  return { ok: true };
}
