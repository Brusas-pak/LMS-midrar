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
// Reads answer in well under a second, so a read that waits 5 s is on a dead socket: it is retried on new
// connections at once instead of making the visitor wait. Writes get longer, as they are never retried.
const READ_TIMEOUT_MS = 5_000;
const WRITE_TIMEOUT_MS = 20_000;

async function createBackend(): Promise<Backend> {
  const url = (process.env.DATABASE_URL || '').trim();
  if (url) {
    const { default: postgres } = await import('postgres');
    // Serverless hosts freeze the process between requests, and the pooler may drop a connection meanwhile.
    // Short idle and life times keep few stale sockets around; connect_timeout stops endless waits on connect.
    // On Vercel, attachDatabasePool keeps the function awake until idle connections are closed properly,
    // so a frozen function never wakes up holding a socket the pooler already cut.
    const { attachDatabasePool } = await import('@vercel/functions');
    const open = () => {
      // max_pipeline 1: one query at a time per connection. Supabase's transaction pooler does not cope with
      // several queries sent down one connection at once (postgres.js does that by default): parallel reads on
      // a page then hung until the timeout. Measured: 9 parallel reads hung forever with pipelining, 0.5 s without.
      const s = postgres(url, { max: 4, max_pipeline: 1, idle_timeout: 5, max_lifetime: 120, connect_timeout: 5, prepare: false });
      if (process.env.VERCEL) attachDatabasePool(s);
      return s;
    };
    // A pause of more than FRESH_AFTER_MS with nothing running most likely means the host froze us; the
    // pooler may have dropped those sockets meanwhile. Then the next query starts on new connections and the
    // old ones are let go gently (never cut while a query is still on them).
    const FRESH_AFTER_MS = 10_000;
    let sql = open();
    let busy = 0;
    let lastDone = Date.now();
    const client = () => {
      if (busy === 0 && Date.now() - lastDone > FRESH_AFTER_MS) {
        const old = sql;
        sql = open();
        old.end({ timeout: 5 }).catch(() => {});
      }
      return sql;
    };
    const run = async <T,>(fn: (s: ReturnType<typeof open>) => Promise<T>) => {
      const s = client();
      busy++;
      try {
        return await fn(s);
      } finally {
        busy--;
        lastDone = Date.now();
      }
    };
    return {
      query: <T extends Row>(text: string, params: unknown[] = []) =>
        run(async (s) => (await s.unsafe(text, params as never[])) as unknown as T[]),
      exec: (text) =>
        run(async (s) => {
          await s.unsafe(text);
        }),
      close: () => sql.end({ timeout: 5 }),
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
  // Only a missing schema_meta table (42P01) means "first run". Any other error (a dropped socket on a cold
  // start) is tried once more and then thrown, so the next request tries again. Re-running the whole schema
  // by mistake takes table locks and made every page wait behind it.
  for (let i = 0; ; i++) {
    try {
      if ((await b.query('SELECT 1 FROM schema_meta WHERE hash = $1', [hash])).length) return;
      break;
    } catch (e) {
      if ((e as { code?: string }).code === '42P01') break;
      if (i >= 1) throw e;
    }
  }
  // lock_timeout: if a table is busy, let go after 3 s instead of making every other query queue behind this one,
  // and try again a moment later: right after a new version goes live, visitors of the old one still read the tables.
  // Both settings end with this transaction.
  for (let i = 0; ; i++) {
    try {
      return await b.exec(
        `SELECT set_config('lock_timeout', '3s', true), set_config('statement_timeout', '60s', true);\n` +
          `SELECT pg_advisory_xact_lock(727274);\n${schema}\n` +
          `CREATE TABLE IF NOT EXISTS schema_meta (hash text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());\n` +
          `INSERT INTO schema_meta (hash) VALUES ('${hash}') ON CONFLICT DO NOTHING;`
      );
    } catch (e) {
      // Another server copy may have been applying the same schema meanwhile: then all is well.
      await new Promise((r) => setTimeout(r, 1000 + Math.random() * 1500));
      if ((await b.query('SELECT 1 FROM schema_meta WHERE hash = $1', [hash]).catch(() => [])).length) return;
      const busy = ['55P03', '40P01'].includes((e as { code?: string }).code ?? ''); // lock timeout, deadlock
      if (!busy || i >= 5) throw e;
    }
  }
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
  // After the timeout the connections are thrown away; a read is then tried once more on fresh ones.
  const isRead = /^\s*SELECT\b/i.test(text);
  const run = async () => {
    const b = await backend();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new DbTimeout()), isRead ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS);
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
    // A read is safe to try again after a dead or cut connection; a write might have gone through, so it is not.
    const code = (e as { code?: string })?.code ?? '';
    const broken = e instanceof DbTimeout || /^(CONNECTION_|ECONNRESET|EPIPE|ETIMEDOUT)/.test(code);
    if (broken && isRead) {
      if (!(e instanceof DbTimeout) && g.__lmsDb) g.__lmsDb = undefined; // start over on new connections
      return run();
    }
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
