import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Schema = typeof schema;
/** Driver-agnostic handle: PGlite locally/in tests, Neon (websocket pool) in production. */
export type DB = PgDatabase<PgQueryResultHKT, Schema>;

const MIGRATIONS_FOLDER = "drizzle";

function isPostgresUrl(url: string | undefined): url is string {
  return !!url && /^postgres(ql)?:\/\//.test(url);
}

/**
 * Open a database.
 * - `postgres://…` → Neon serverless (supports transactions, unlike neon-http).
 * - anything else → PGlite: a directory path, or `memory://` for tests.
 */
export async function openDb(url = process.env.DATABASE_URL ?? "./.pglite"): Promise<DB> {
  if (isPostgresUrl(url)) {
    const { Pool } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-serverless");
    return drizzle({ client: new Pool({ connectionString: url }), schema }) as unknown as DB;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const client = url === "memory://" ? new PGlite() : new PGlite(url);
  return drizzle({ client, schema }) as unknown as DB;
}

export async function migrateDb(db: DB, url = process.env.DATABASE_URL ?? "./.pglite") {
  if (isPostgresUrl(url)) {
    const { migrate } = await import("drizzle-orm/neon-serverless/migrator");
    await migrate(db as never, { migrationsFolder: MIGRATIONS_FOLDER });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db as never, { migrationsFolder: MIGRATIONS_FOLDER });
  }
}

// One shared instance per server process (Next.js dev reloads modules, so keep it on globalThis).
const g = globalThis as unknown as { __collabDb?: Promise<DB> };
export function getDb(): Promise<DB> {
  g.__collabDb ??= openDb();
  return g.__collabDb;
}
