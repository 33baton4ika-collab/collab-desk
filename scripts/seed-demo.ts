import "dotenv/config";
import { eq } from "drizzle-orm";
import { migrateDb, openDb } from "../src/db/client";
import { workspaces } from "../src/db/schema";
import { DEMO_SETTINGS, generateDemo } from "../src/lib/demo/generate";
import { insertDemo } from "../src/lib/demo/insert";

/**
 * (Re)create the reference demo workspace (kind = "seed").
 * Visitor sandboxes are copied from it (stage 8). Safe to run repeatedly.
 */
async function main() {
  const db = await openDb();
  await migrateDb(db);

  await db.delete(workspaces).where(eq(workspaces.kind, "seed")); // cascades to all demo rows
  const [ws] = await db
    .insert(workspaces)
    .values({ kind: "seed", name: "Демо (синтетичні дані)", settings: DEMO_SETTINGS })
    .returning();

  const data = generateDemo({ now: new Date(), workspaceId: ws.id });
  await insertDemo(db, data);

  console.log(
    `Seed workspace ${ws.id}: ${data.bloggers.length} bloggers, ${data.messages.length} messages, ` +
      `${data.events.length} email events, ${data.followups.length} follow-ups due today.`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("Demo seed failed:", err);
  process.exit(1);
});
