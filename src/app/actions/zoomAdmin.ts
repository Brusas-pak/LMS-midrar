'use server';

import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { vaultUser } from '@/lib/zoomVault';
import type { ActionResult } from './courses';

// ── Zoom accounts (the main one lives in the server's env; extra ones here, secret encrypted) ──

/** Adds an extra Zoom account after Zoom accepts its keys. The secret is encrypted and never shown again. */
export async function addZoomAccount(label: string, accountId: string, clientId: string, secret: string): Promise<ActionResult> {
  // Only the super admin, with the Zoom accounts page opened by its own password.
  const admin = await vaultUser();
  if (!admin) return { ok: false, error: 'The Zoom accounts page is locked. Open it again with its password.' };
  const { secretsReady, seal } = await import('@/lib/secretBox');
  if (!secretsReady()) return { ok: false, error: 'DATA_KEY is not set on the server, so secrets cannot be stored safely.' };
  const l = String(label || '').trim().replace(/\s+/g, ' ');
  const a = String(accountId || '').trim();
  const c = String(clientId || '').trim();
  const s = String(secret || '').trim();
  if (l.length < 2 || l.length > 80) return { ok: false, error: 'Give the account a name (2 to 80 characters), for example "Office Zoom 2".' };
  const keyLike = /^[A-Za-z0-9_-]{8,80}$/;
  if (!keyLike.test(a) || !keyLike.test(c) || !keyLike.test(s)) return { ok: false, error: 'Paste the Account ID, Client ID and Client Secret of a Server-to-Server OAuth app.' };
  if (await queryOne('SELECT 1 FROM zoom_accounts WHERE account_id = $1 AND client_id = $2', [a, c])) {
    return { ok: false, error: 'This Zoom account is already in the list.' };
  }
  const { testCreds } = await import('@/lib/zoom');
  try {
    await testCreds({ accountId: a, clientId: c, secret: s });
  } catch {
    return { ok: false, error: 'Zoom did not accept these keys. Check them and that the app is activated.' };
  }
  const row = await queryOne<{ id: string }>(
    'INSERT INTO zoom_accounts (label, account_id, client_id, secret_enc, added_by) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [l, a, c, seal(s), admin.id]
  );
  await audit(admin.id, 'create', 'zoom_account', Number(row!.id), { label: l }); // never the keys
  revalidatePath('/admin/zoom');
  revalidatePath('/admin/settings');
  return { ok: true, id: Number(row!.id) };
}

export async function setZoomAccountActive(id: number, active: boolean): Promise<ActionResult> {
  const admin = await vaultUser();
  if (!admin) return { ok: false, error: 'The Zoom accounts page is locked. Open it again with its password.' };
  const row = await queryOne('UPDATE zoom_accounts SET active = $2 WHERE id = $1 RETURNING id', [id, !!active]);
  if (!row) return { ok: false, error: 'Not found.' };
  await audit(admin.id, active ? 'enable' : 'disable', 'zoom_account', id);
  revalidatePath('/admin/zoom');
  revalidatePath('/admin/settings');
  return { ok: true };
}

/** The starting position of the class form's "upload the recording by itself" switch (per site: the demo has its own). */
export async function setRecordingAutoAdd(on: boolean): Promise<ActionResult> {
  const admin = await requireUser('admin');
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('recordings', $1::text::jsonb, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [JSON.stringify({ autoAdd: !!on }), admin.id]
  );
  await audit(admin.id, 'update', 'setting', null, { recordingsAutoAdd: !!on });
  revalidatePath('/admin/settings');
  return { ok: true };
}

/**
 * Looks for finished classes recorded in the Zoom cloud whose switch "upload the recording" was on, and puts each recording
 * in the class's section as a link (Zoom keeps the video; our storage is not used). Staff only.
 */
export async function syncRecordings(): Promise<{ ok: true; added: number } | { ok: false; error: string }> {
  const staff = await requireUser('admin', 'trainer');
  const { getRecording, zoomConfigured } = await import('@/lib/zoom');
  if (!zoomConfigured()) return { ok: true, added: 0 };
  const due = await query<{ activity_id: string; section_id: string; title: string; zoom_meeting_id: string; zoom_account_id: string | null }>(
    `SELECT l.activity_id, a.section_id, a.title, l.zoom_meeting_id, l.zoom_account_id
       FROM live_classes l JOIN activities a ON a.id = l.activity_id AND NOT a.archived
      WHERE l.cloud_recording AND l.auto_add_recording AND l.recording_activity_id IS NULL AND NOT l.zoom_deleted
        AND l.start_at + (l.duration_min + 20) * interval '1 minute' < now()
        AND l.start_at > now() - interval '30 days'
      ORDER BY l.rec_checked_at NULLS FIRST, l.start_at DESC LIMIT 5`
  );
  // A class nobody recorded (or a Zoom plan without cloud recording) goes to the end of the queue.
  if (due.length) await query('UPDATE live_classes SET rec_checked_at = now() WHERE activity_id = ANY($1::bigint[])', [due.map((c) => c.activity_id)]);
  let added = 0;
  for (const c of due) {
    try {
      const rec = await getRecording(c.zoom_meeting_id, c.zoom_account_id === null ? null : Number(c.zoom_account_id));
      if (!rec?.share_url || !/^https:\/\/([a-z0-9-]+\.)*zoom\.us\//i.test(rec.share_url)) continue;
      const row = await queryOne<{ id: string }>(
        `INSERT INTO activities (section_id, kind, title, url, created_by, sort)
         SELECT $1, 'link', $2, $3, $4, COALESCE((SELECT MAX(sort) + 1 FROM activities WHERE section_id = $1), 0)
          WHERE NOT EXISTS (SELECT 1 FROM live_classes WHERE activity_id = $5 AND recording_activity_id IS NOT NULL)
         RETURNING id`,
        [c.section_id, `Recording: ${c.title}${rec.password ? ` (passcode ${rec.password})` : ''}`.slice(0, 150), rec.share_url, staff.id, c.activity_id]
      );
      if (!row) continue;
      await query('UPDATE live_classes SET recording_activity_id = $2 WHERE activity_id = $1', [c.activity_id, row.id]);
      await audit(staff.id, 'create', 'activity', Number(row.id), { kind: 'recording', of: Number(c.activity_id) });
      added++;
    } catch (e) {
      console.error(e);
    }
  }
  return { ok: true, added };
}
