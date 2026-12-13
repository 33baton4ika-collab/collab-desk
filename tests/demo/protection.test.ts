import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { jobRuns, workspaces } from "@/db/schema";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { runJob } from "@/lib/jobs";
import { isPrefetch, mayCreateSandbox } from "@/lib/sandbox-guard";
import { SANDBOX_LIMITS, cleanupInactiveSandboxes, evictOverCap, hashIp, resolveWorkspace } from "@/lib/workspace";
import { createTestDb } from "../helpers/db";

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
const HTML = "text/html,application/xhtml+xml,*/*;q=0.8";
const req = (o: Partial<Parameters<typeof mayCreateSandbox>[0]> = {}) =>
  mayCreateSandbox({ method: "GET", userAgent: CHROME, accept: HTML, prefetch: false, ...o });

describe("mayCreateSandbox", () => {
  it("allows a normal browser navigation", () => expect(req()).toBe(true));

  it.each([
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "facebookexternalhit/1.1",
    "TelegramBot (like TwitterBot)",
    "Slackbot-LinkExpanding 1.0",
    "curl/8.4.0",
    "python-requests/2.32",
    "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/141.0",
  ])("refuses %s", (ua) => expect(req({ userAgent: ua })).toBe(false));

  it("refuses HEAD, missing UA, non-HTML and prefetch requests", () => {
    expect(req({ method: "HEAD" })).toBe(false);
    expect(req({ userAgent: null })).toBe(false);
    expect(req({ accept: "*/*" })).toBe(false);
    expect(req({ prefetch: true })).toBe(false);
  });

  it("detects prefetch headers", () => {
    expect(isPrefetch(new Headers({ "sec-purpose": "prefetch;prerender" }))).toBe(true);
    expect(isPrefetch(new Headers({ "next-router-prefetch": "1" }))).toBe(true);
    expect(isPrefetch(new Headers())).toBe(false);
  });
});

describe("hashIp", () => {
  it("never stores the raw IP and depends on the salt", () => {
    const h = hashIp("203.0.113.7", "s1")!;
    expect(h).not.toContain("203.0.113.7");
    expect(h).toHaveLength(32);
    expect(hashIp("203.0.113.7", "s2")).not.toBe(h);
    expect(hashIp(null)).toBeNull();
  });
});

describe("sandbox limits (real Postgres)", () => {
  const NOW = new Date("2026-12-12T12:00:00Z");
  const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

  async function seedEmpty(db: Awaited<ReturnType<typeof createTestDb>>, rows: { seen: Date; ip?: string; created?: Date }[]) {
    return db
      .insert(workspaces)
      .values(rows.map((r) => ({ kind: "demo" as const, name: "x", lastSeenAt: r.seen, createdAt: r.created ?? r.seen, createdIpHash: r.ip ?? null })))
      .returning({ id: workspaces.id });
  }

  it(`limits one IP to ${SANDBOX_LIMITS.perIpPerHour} sandboxes per hour`, async () => {
    const db = await createTestDb();
    const { createDemoSandbox } = await import("@/lib/workspace");
    const seeded = await seedEmpty(
      db,
      Array.from({ length: SANDBOX_LIMITS.perIpPerHour }, (_, i) => ({ seen: ago(0.5), created: ago(0.9 - i * 0.01), ip: "ip-a" })),
    );
    // over the limit: no new copy, but the visitor is sent to the newest sandbox from that address
    expect(await createDemoSandbox(db, { now: NOW, ipHash: "ip-a" })).toEqual({
      ok: false,
      reason: "rate_limited",
      reuseId: seeded[seeded.length - 1].id,
    });
    // another IP, or the same one an hour later, is fine
    expect((await createDemoSandbox(db, { now: NOW, ipHash: "ip-b" })).ok).toBe(true);
    expect((await createDemoSandbox(db, { now: new Date(NOW.getTime() + 3_600_000), ipHash: "ip-a" })).ok).toBe(true);
  });

  it("evicts the least recently used sandboxes above the cap and never touches seed/team", async () => {
    const db = await createTestDb();
    const [oldest, , newest] = await seedEmpty(db, [{ seen: ago(50) }, { seen: ago(20) }, { seen: ago(1) }]);
    await db.insert(workspaces).values([{ kind: "seed", name: "s", lastSeenAt: ago(9999) }, { kind: "team", name: "t", lastSeenAt: ago(9999) }]);
    expect(await evictOverCap(db, 2)).toBe(1);
    const left = (await db.select().from(workspaces)).map((w) => w.id);
    expect(left).not.toContain(oldest.id);
    expect(left).toContain(newest.id);
    expect(left).toHaveLength(4);
  });

  it("cleans up sandboxes idle for 7+ days only", async () => {
    const db = await createTestDb();
    await seedEmpty(db, [{ seen: ago(24 * 8) }, { seen: ago(24 * 6) }]);
    await db.insert(workspaces).values({ kind: "seed", name: "s", lastSeenAt: ago(24 * 30) });
    expect(await cleanupInactiveSandboxes(db, NOW)).toBe(1);
    expect(await db.$count(workspaces)).toBe(2);
  });

  it("refreshes last_seen_at at most once an hour", async () => {
    const db = await createTestDb();
    const [a, b] = await seedEmpty(db, [{ seen: ago(0.5) }, { seen: ago(3) }]);
    await resolveWorkspace(db, a.id, NOW);
    await resolveWorkspace(db, b.id, NOW);
    const seen = Object.fromEntries((await db.select().from(workspaces)).map((w) => [w.id, w.lastSeenAt.getTime()]));
    expect(seen[a.id]).toBe(ago(0.5).getTime());
    expect(seen[b.id]).toBe(NOW.getTime());
  });
});

describe("cron plumbing", () => {
  it("accepts only the exact bearer secret", () => {
    expect(isAuthorizedCron("Bearer s3cret", "s3cret")).toBe(true);
    expect(isAuthorizedCron("Bearer wrong", "s3cret")).toBe(false);
    expect(isAuthorizedCron(null, "s3cret")).toBe(false);
    expect(isAuthorizedCron("Bearer ", "")).toBe(false); // no secret configured → nothing runs
  });

  it("records job success and failure in job_runs", async () => {
    const db = await createTestDb();
    vi.spyOn(console, "error").mockImplementation(() => {});
    await runJob(db, "ok_job", async () => ({ n: 1 }));
    const failed = await runJob(db, "bad_job", async () => {
      throw new Error("boom");
    });
    expect(failed).toEqual({ ok: false, error: "boom" });
    const [bad] = await db.select().from(jobRuns).where(eq(jobRuns.job, "bad_job"));
    expect(bad).toMatchObject({ ok: false, error: "boom" });
    expect(bad.finishedAt).not.toBeNull();
  });
});
