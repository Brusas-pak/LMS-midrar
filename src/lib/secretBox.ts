import 'server-only';
import crypto from 'node:crypto';

/**
 * Encrypts small secrets (such as an extra Zoom account's client secret) before they go into the
 * database: AES-256-GCM with DATA_KEY from the server's env. Without DATA_KEY nothing is stored.
 * A copy of the database alone is then useless to anyone who takes it.
 */
function key(): Buffer | null {
  const raw = (process.env.DATA_KEY || '').trim();
  if (raw.length < 32) return null;
  return crypto.createHash('sha256').update(raw).digest();
}

export const secretsReady = () => key() !== null;

export function seal(plain: string): string {
  const k = key();
  if (!k) throw new Error('DATA_KEY is not set on the server.');
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${body.toString('base64url')}`;
}

export function open(sealed: string): string {
  const k = key();
  if (!k) throw new Error('DATA_KEY is not set on the server.');
  const [v, iv, tag, body] = sealed.split('.');
  if (v !== 'v1' || !iv || !tag || !body) throw new Error('Unknown secret format.');
  const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
}
