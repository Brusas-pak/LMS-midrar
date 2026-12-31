import { connection } from 'next/server';
import { queryOne } from '@/lib/db';

/** The occasion that is on today, or null. For everybody, also before sign-in: only what the office switched on, never a draft. */
export async function GET() {
  await connection();
  const row = await queryOne(
    `SELECT id::int AS id, title, note, effect, link, button FROM occasions
      WHERE visible AND NOT archived AND (now() AT TIME ZONE 'Asia/Karachi')::date BETWEEN starts AND ends
      ORDER BY starts DESC, id DESC LIMIT 1`
  );
  return Response.json({ occasion: row ?? null }, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60' } });
}
