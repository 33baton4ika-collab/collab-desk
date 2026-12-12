import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { WORKSPACE_COOKIE, resolveWorkspace } from "./workspace";

/**
 * Workspace of the current request (server components and server actions).
 * No valid sandbox → send the visitor to create one and come back.
 */
export async function requireWorkspace() {
  // Per-visitor data is never part of a prerendered shell. Must come before getDb():
  // opening the DB reads the clock, which Cache Components forbids during prerender.
  await connection();
  const db = await getDb();
  const ws = await resolveWorkspace(db, (await cookies()).get(WORKSPACE_COOKIE)?.value);
  if (!ws) {
    const back = (await headers()).get("x-pathname") ?? "/";
    redirect(`/sandbox/new?next=${encodeURIComponent(back)}`);
  }
  return { db, ws };
}
