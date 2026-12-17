import 'server-only';
import crypto from 'node:crypto';
import { queryOne } from '@/lib/db';

/** The student's card code, made on first use. */
export async function cardCodeFor(userId: number): Promise<string> {
  const row = await queryOne<{ card_code: string | null }>('SELECT card_code FROM users WHERE id = $1', [userId]);
  if (row?.card_code) return row.card_code;
  const code = `AM-${crypto.randomBytes(9).toString('base64url')}`;
  const set = await queryOne<{ card_code: string }>(
    'UPDATE users SET card_code = COALESCE(card_code, $1) WHERE id = $2 RETURNING card_code',
    [code, userId]
  );
  return set!.card_code;
}
