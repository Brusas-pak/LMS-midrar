'use server';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { clientIp, hit, waitText } from '@/lib/rateLimit';
import { normalizePhone } from '@/lib/phone';
import type { ActionResult } from './courses';

export type CheckResult =
  | { ok: true; phone: string; official: true; team: string; whatsapp: boolean; calls: boolean }
  | { ok: true; phone: string; official: false }
  | { ok: false; error: string };

const BAD_NUMBER = 'Write the number with its country code, like +92 300 1234567 or 0300 1234567.';

/**
 * Public: is this number really Al Midrar's? Answers with the team only (never a person's name),
 * and only a few checks per visitor, so nobody can sweep through numbers to map the staff.
 */
export async function checkNumber(raw: string): Promise<CheckResult> {
  const ip = await clientIp();
  const v = ip ? await hit('verifyIp', ip) : await hit('verifyAll', 'all');
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const phone = normalizePhone(String(raw ?? '').slice(0, 30));
  if (!phone) return { ok: false, error: BAD_NUMBER };
  const row = await queryOne<{ team: string; whatsapp: boolean; calls: boolean }>(
    'SELECT team, whatsapp, calls FROM official_numbers WHERE phone = $1 AND active',
    [phone]
  );
  return row ? { ok: true, phone, official: true, team: row.team, whatsapp: row.whatsapp, calls: row.calls } : { ok: true, phone, official: false };
}

/** Public: report a number that pretends to be Al Midrar. Official numbers cannot be reported this way. */
export async function reportNumber(raw: string, note: string): Promise<ActionResult> {
  const ip = await clientIp();
  const v = ip ? await hit('reportIp', ip) : await hit('verifyAll', 'all');
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const phone = normalizePhone(String(raw ?? '').slice(0, 30));
  if (!phone) return { ok: false, error: BAD_NUMBER };
  if (await queryOne('SELECT 1 FROM official_numbers WHERE phone = $1 AND active', [phone])) return { ok: false, error: 'This is an official number.' };
  const text = String(note ?? '').trim().replace(/\s+/g, ' ').slice(0, 300);
  await query('INSERT INTO number_reports (phone, note) VALUES ($1, $2)', [phone, text]);
  revalidatePath('/admin/website');
  return { ok: true };
}

export type OfficialNumber = { id: number | null; phone: string; team: string; whatsapp: boolean; calls: boolean; active: boolean };

/** Admin: add an official number, or change one. Numbers are switched off, never deleted. */
export async function saveOfficialNumber(n: OfficialNumber): Promise<ActionResult> {
  const admin = await requireUser('admin');
  const phone = normalizePhone(String(n?.phone ?? '').slice(0, 30));
  if (!phone) return { ok: false, error: BAD_NUMBER };
  const team = String(n.team ?? '').trim().replace(/\s+/g, ' ');
  if (team.length < 2 || team.length > 60) return { ok: false, error: 'Write the team, like “Admissions team” (2 to 60 characters). Not a person’s name.' };
  const flags = [n.whatsapp !== false, n.calls !== false, n.active !== false];
  const id = n.id === null || n.id === undefined ? null : Number(n.id);
  const other = await queryOne<{ id: string }>('SELECT id FROM official_numbers WHERE phone = $1', [phone]);
  if (other && Number(other.id) !== id) return { ok: false, error: 'This number is already in the list.' };
  if (id === null) {
    const row = await queryOne<{ id: string }>(
      'INSERT INTO official_numbers (phone, team, whatsapp, calls, active, added_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [phone, team, ...flags, admin.id]
    );
    await audit(admin.id, 'create', 'official_number', Number(row!.id), { phone, team });
  } else {
    if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Unknown number.' };
    const done = await query('UPDATE official_numbers SET phone = $2, team = $3, whatsapp = $4, calls = $5, active = $6, updated_at = now() WHERE id = $1 RETURNING id', [
      id, phone, team, ...flags,
    ]);
    if (!done.length) return { ok: false, error: 'Unknown number.' };
    await audit(admin.id, 'update', 'official_number', id, { phone, team, active: flags[2] });
  }
  revalidatePath('/admin/website');
  return { ok: true };
}

/** Admin: mark a report as looked at. */
export async function markReportChecked(id: number): Promise<ActionResult> {
  const admin = await requireUser('admin');
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Unknown report.' };
  const done = await query("UPDATE number_reports SET status = 'checked', checked_by = $2 WHERE id = $1 AND status = 'new' RETURNING id", [id, admin.id]);
  if (!done.length) return { ok: false, error: 'Already checked.' };
  await audit(admin.id, 'update', 'number_report', id, { status: 'checked' });
  revalidatePath('/admin/website');
  return { ok: true };
}
