import { createHash } from "node:crypto";
import { and, asc, count, desc, eq, gte, inArray, lt } from "drizzle-orm";
import type { DB } from "@/db/client";
import { workspaces } from "@/db/schema";
import { DEMO_SETTINGS, demoForNow } from "@/lib/demo/generate";
import { insertDemo } from "@/lib/demo/insert";

export { WORKSPACE_COOKIE } from "./workspace-cookie";
export const WORKSPACE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

/** Limits that keep the free database tier safe. ~5 MB per sandbox. */
export const SANDBOX_LIMITS = {
  perIpPerHour: Number(process.env.SANDBOX_PER_IP_PER_HOUR ?? 30),
  maxSandboxes: 300,
  inactiveDays: 7,
  /** last_seen_at is written at most this often per sandbox */
  touchEveryMs: 60 * 60 * 1000,
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function hashIp(ip: string | null, salt = process.env.IP_HASH_SALT ?? "dev-only-salt"): string | null {
  if (!ip) return null;
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

/**
 * Over the limit we do not leave the visitor at an error page: `reuseId` is the newest sandbox
 * created from the same address (home Wi-Fi, an office), so they land in a working demo.
 */
export type CreateSandboxResult = { ok: true; id: string } | { ok: false; reason: "rate_limited"; reuseId: string | null };

/**
 * Create a fresh demo sandbox: a private copy of the synthetic dataset, dated relative to now.
 * Enforces the per-IP limit and the global cap (evicting the least recently used sandboxes).
 */
export async function createDemoSandbox(
  db: DB,
  { now = new Date(), ipHash = null }: { now?: Date; ipHash?: string | null } = {},
): Promise<CreateSandboxResult> {
  if (ipHash) {
    const [{ n }] = await db
      .select({ n: count() })
      .from(workspaces)
      .where(and(eq(workspaces.createdIpHash, ipHash), gte(workspaces.createdAt, new Date(now.getTime() - 3_600_000))));
    if (n >= SANDBOX_LIMITS.perIpPerHour) {
      const [latest] = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(and(eq(workspaces.createdIpHash, ipHash), eq(workspaces.kind, "demo")))
        .orderBy(desc(workspaces.createdAt))
        .limit(1);
      return { ok: false, reason: "rate_limited", reuseId: latest?.id ?? null };
    }
  }

  await evictOverCap(db, SANDBOX_LIMITS.maxSandboxes - 1);

  const [ws] = await db
    .insert(workspaces)
    .values({ kind: "demo", name: "Демо-пісочниця", settings: DEMO_SETTINGS, createdIpHash: ipHash, createdAt: now, lastSeenAt: now })
    .returning({ id: workspaces.id });
  try {
    await insertDemo(db, demoForNow(now, ws.id));
  } catch (e) {
    await db.delete(workspaces).where(eq(workspaces.id, ws.id)); // no half-filled sandboxes
    throw e;
  }
  return { ok: true, id: ws.id };
}

/** Keep at most `keep` demo sandboxes, deleting the least recently used. Returns how many were deleted. */
export async function evictOverCap(db: DB, keep: number): Promise<number> {
  const [{ n }] = await db.select({ n: count() }).from(workspaces).where(eq(workspaces.kind, "demo"));
  const excess = n - keep;
  if (excess <= 0) return 0;
  const victims = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.kind, "demo"))
    .orderBy(asc(workspaces.lastSeenAt))
    .limit(excess);
  await db.delete(workspaces).where(inArray(workspaces.id, victims.map((v) => v.id)));
  return victims.length;
}

/** Delete demo sandboxes nobody opened for `inactiveDays`. Rows cascade. */
export async function cleanupInactiveSandboxes(db: DB, now = new Date(), days = SANDBOX_LIMITS.inactiveDays): Promise<number> {
  const cutoff = new Date(now.getTime() - days * 86_400_000);
  const deleted = await db
    .delete(workspaces)
    .where(and(eq(workspaces.kind, "demo"), lt(workspaces.lastSeenAt, cutoff)))
    .returning({ id: workspaces.id });
  return deleted.length;
}

/** Validate a workspace id from the cookie. Returns null if missing, malformed or deleted. */
export async function resolveWorkspace(db: DB, cookieValue: string | undefined, now = new Date()) {
  if (!cookieValue || !UUID_RE.test(cookieValue)) return null;
  const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, cookieValue)).limit(1);
  if (!ws || ws.kind === "seed") return null; // the reference dataset is never edited through the UI
  if (now.getTime() - ws.lastSeenAt.getTime() > SANDBOX_LIMITS.touchEveryMs) {
    await db.update(workspaces).set({ lastSeenAt: now }).where(eq(workspaces.id, ws.id));
  }
  return ws;
}

