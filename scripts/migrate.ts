import "dotenv/config";
import { migrateDb, openDb } from "../src/db/client";

async function main() {
  const db = await openDb();
  await migrateDb(db);
  console.log("Migrations applied.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
