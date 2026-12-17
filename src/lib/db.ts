import 'server-only';
import crypto from 'node:crypto';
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
  close(): Promise<void>;
}

// A query that has not answered by then is treated as a dead connection (see query() below).
const QUERY_TIMEOUT_MS = 20_000;

async function createBackend(): Promise<Backend> {
  const url = (process.env.DATABASE_URL || '').trim();
  if (url) {
    const { default: postgres } = await import('postgres');
    // Serverless hosts freeze the process between requests, and the pooler may drop a connection meanwhile.
    // Short idle and life times keep few stale sockets around; connect_timeout stops endless waits on connect.
    const sql = postgres(url, { max: 4, idle_timeout: 5, max_lifetime: 120, connect_timeout: 10, prepare: false });
    return {
      query: async <T extends Row>(text: string, params: unknown[] = []) =>
        (await sql.unsafe(text, params as never[])) as unknown as T[],
      exec: async (text) => {
        await sql.unsafe(text);
      },
      close: () => sql.end({ timeout: 0 }),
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
    close: async () => {},
  };
}

/**
 * Brings the database up to db/schema.sql. Skipped when this exact schema was already applied, so a new
 * server copy starts fast. The advisory lock makes copies that start together take turns, instead of
 * changing the same tables at once.
 */
async function migrate(b: Backend) {
  const schema = fs.readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8');
  const hash = crypto.createHash('sha256').update(schema).digest('hex');
  try {
    if ((await b.query('SELECT 1 FROM schema_meta WHERE hash = $1', [hash])).length) return;
  } catch {
    // first run: the table is not there yet
  }
  await b.exec(
    `SELECT pg_advisory_xact_lock(727274);\n${schema}\n` +
      `CREATE TABLE IF NOT EXISTS schema_meta (hash text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());\n` +
      `INSERT INTO schema_meta (hash) VALUES ('${hash}') ON CONFLICT DO NOTHING;`
  );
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
  // A frozen-and-thawed server can hold a dead connection, where a query would wait forever.
  // After QUERY_TIMEOUT_MS the connections are thrown away; a read is then tried once more on fresh ones.
  const run = async () => {
    const b = await backend();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new DbTimeout()), QUERY_TIMEOUT_MS);
    });
    try {
      return await Promise.race([b.query<T>(text, params), timeout]);
    } catch (e) {
      if (e instanceof DbTimeout && g.__lmsDb) {
        g.__lmsDb = undefined;
        b.close().catch(() => {});
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    return await run();
  } catch (e) {
    if (e instanceof DbTimeout && /^\s*SELECT\b/i.test(text)) return run();
    throw e;
  }
}

class DbTimeout extends Error {
  constructor() {
    super('The database did not answer in time. Please try again.');
  }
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
