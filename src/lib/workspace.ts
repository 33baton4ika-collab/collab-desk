import { eq } from "drizzle-orm";
import type { DB } from "@/db/client";
import { workspaces } from "@/db/schema";

/**
 * Which workspace the current request works with.
 * Stage 1: a single local team workspace, created on first use.
 * Stage 8 replaces this with per-visitor demo sandboxes (cookie → workspace).
 */
export async function getCurrentWorkspaceId(db: DB): Promise<string> {
  const [found] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.kind, "team")).limit(1);
  if (found) return found.id;
  const [created] = await db
    .insert(workspaces)
    .values({ kind: "team", name: "Моя команда" })
    .returning({ id: workspaces.id });
  return created.id;
}
