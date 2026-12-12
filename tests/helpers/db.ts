import { migrateDb, openDb, type DB } from "@/db/client";

/** Fresh in-memory Postgres with all migrations applied. */
export async function createTestDb(): Promise<DB> {
  const db = await openDb("memory://");
  await migrateDb(db, "memory://");
  return db;
}
