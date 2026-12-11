import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { connection } from 'next/server';

/**
 * The only place that talks to the database.
 *
 * - DATABASE_URL set (Supabase for the demo, plain PostgreSQL on the company server): uses `postgres`.
 * - Not set (local development): an embedded PostgreSQL (PGlite) stored in `.data/pglite`,
 *   so the app runs on any machine with nothing installed.
 *
 * Both run the same SQL with $1, $2 … parameters.
 */

type Row = Record<string, unknown>;
interface Backend {
  query<T extends Row>(text: string, params?: unknown[]): Promise<T[]>;
  exec(text: string): Promise<void>;
}

async function createBackend(): Promise<Backend> {
  const url = (process.env.DATABASE_URL || '').trim();
  if (url) {
    const { default: postgres } = await import('postgres');
    const sql = postgres(url, { max: 5, idle_timeout: 20, prepare: false });
    return {
      query: async <T extends Row>(text: string, params: unknown[] = []) =>
        (await sql.unsafe(text, params as never[])) as unknown as T[],
      exec: async (text) => {
        await sql.unsafe(text);
      },
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = path.join(process.cwd(), '.data', 'pglite');
  fs.mkdirSync(dir, { recursive: true });
  const db = await PGlite.create(dir);
  return {
    query: async <T extends Row>(text: string, params: unknown[] = []) =>
      (await db.query<T>(text, params)).rows,
    exec: async (text) => {
      await db.exec(text);
    },
  };
}

async function migrate(b: Backend) {
  const schema = fs.readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8');
  await b.exec(schema);
}

// One backend per server process, kept across dev hot reloads.
const g = globalThis as unknown as { __lmsDb?: Promise<Backend> };

function backend(): Promise<Backend> {
  if (!g.__lmsDb) {
    g.__lmsDb = createBackend().then(async (b) => {
      await migrate(b);
      return b;
    });
    g.__lmsDb.catch(() => {
      g.__lmsDb = undefined;
    });
  }
  return g.__lmsDb;
}

export async function query<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  // Database data is always live: tell Next.js not to prerender anything that reads it.
  try {
    await connection();
  } catch {
    // outside a request (scripts): nothing to tell
  }
  return (await backend()).query<T>(text, params);
}

export async function queryOne<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function audit(
  userId: number | null,
  action: string,
  entity: string,
  entityId: number | null,
  detail: Record<string, unknown> = {}
) {
  await query(
    'INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES ($1, $2, $3, $4, $5)',
    [userId, action, entity, entityId, JSON.stringify(detail)]
  );
}
