import { eq } from "drizzle-orm";
import type { DB } from "@/db/client";
import { workspaces } from "@/db/schema";
import { DEMO_SETTINGS, generateDemo } from "@/lib/demo/generate";
import { insertDemo } from "@/lib/demo/insert";

/** Cookie holding the visitor's sandbox workspace id. */
export { WORKSPACE_COOKIE } from "./workspace-cookie";
export const WORKSPACE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Create a fresh demo sandbox: a private copy of the synthetic dataset, dated relative to now. */
export async function createDemoSandbox(db: DB, now = new Date()): Promise<string> {
  const [ws] = await db
    .insert(workspaces)
    .values({ kind: "demo", name: "Демо-пісочниця", settings: DEMO_SETTINGS })
    .returning({ id: workspaces.id });
  try {
    await insertDemo(db, generateDemo({ now, workspaceId: ws.id }));
  } catch (e) {
    await db.delete(workspaces).where(eq(workspaces.id, ws.id)); // no half-filled sandboxes
    throw e;
  }
  return ws.id;
}

/** Validate a workspace id from the cookie. Returns null if missing, malformed or deleted. */
export async function resolveWorkspace(db: DB, cookieValue: string | undefined) {
  if (!cookieValue || !UUID_RE.test(cookieValue)) return null;
  const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, cookieValue)).limit(1);
  if (!ws || ws.kind === "seed") return null; // the reference dataset is never edited through the UI
  return ws;
}
