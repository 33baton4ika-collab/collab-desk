import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { bloggerStats, bloggers, workspaces } from "@/db/schema";
import { runTelegramWorker, type PageLoader } from "../../worker/telegram/core";
import { createTestDb } from "../helpers/db";

const NOW = new Date("2026-12-14T04:00:00Z");
const page = readFileSync(new URL("./fixtures/tme-channel.html", import.meta.url), "utf8");

async function setup() {
  const db = await createTestDb();
  const [team] = await db.insert(workspaces).values({ kind: "team", name: "T" }).returning();
  const [demo] = await db.insert(workspaces).values({ kind: "demo", name: "D" }).returning();
  const mk = (ws: string, h: string, extra = {}) =>
    db.insert(bloggers).values({ workspaceId: ws, name: h, handle: h, handleNorm: h, platform: "telegram", profileUrl: `https://t.me/${h}`, profileUrlNorm: `t.me/${h}`, ...extra }).returning().then((r) => r[0]);
  const good = await mk(team.id, "good_channel");
  const broken = await mk(team.id, "broken_channel");
  const fresh = await mk(team.id, "fresh_channel");
  await db.insert(bloggerStats).values({ bloggerId: fresh.id, source: "telegram_scrape", status: "ok", subscribers: 1, fetchedAt: new Date(NOW.getTime() - 86_400_000) });
  await mk(team.id, "synthetic_one", { isSynthetic: true });
  await mk(demo.id, "visitor_import");
  return { db, good, broken, fresh };
}

const quiet = { sleep: async () => {}, log: () => {}, now: NOW };

describe("Telegram worker", () => {
  it("scrapes only stale real channels of team workspaces; one broken page does not stop the run", async () => {
    const { db, good, broken } = await setup();
    const load = vi.fn<PageLoader>(async (url) =>
      url.endsWith("broken_channel") ? { html: "<html>changed</html>", finalUrl: url, status: 200 } : { html: page, finalUrl: url, status: 200 },
    );
    const s = await runTelegramWorker(db, load, quiet);
    expect(s).toEqual({ channels: 2, ok: 1, failed: 1, stoppedEarly: false });
    expect(load.mock.calls.map((c) => c[0]).sort()).toEqual(["https://t.me/s/broken_channel", "https://t.me/s/good_channel"]);
    const [ok] = await db.select().from(bloggerStats).where(eq(bloggerStats.bloggerId, good.id));
    expect(ok).toMatchObject({ status: "ok", subscribers: 23_400 });
    const [bad] = await db.select().from(bloggerStats).where(eq(bloggerStats.bloggerId, broken.id));
    expect(bad.status).toBe("failed");
  });

  it("retries network errors with back-off, then records the failure", async () => {
    const { db } = await setup();
    const sleeps: number[] = [];
    const load = vi.fn<PageLoader>(async () => { throw new Error("net::ERR_TIMED_OUT"); });
    const s = await runTelegramWorker(db, load, { ...quiet, retries: 2, sleep: async (ms) => { sleeps.push(ms); }, pause: { min: 0, max: 0 } });
    expect(s.failed).toBe(2);
    expect(load).toHaveBeenCalledTimes(6); // 2 channels × (1 + 2 retries)
    expect(sleeps.filter((m) => m >= 10_000)).toEqual([10_000, 20_000, 10_000, 20_000]);
  });

  it("stops the whole run when t.me starts rate-limiting", async () => {
    const { db } = await setup();
    const load = vi.fn<PageLoader>(async (url) => ({ html: "", finalUrl: url, status: 429 }));
    const s = await runTelegramWorker(db, load, quiet);
    expect(s.stoppedEarly).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a redirect away from /s/ means no public preview", async () => {
    const { db, good } = await setup();
    const load = vi.fn<PageLoader>(async (url) => ({ html: "", finalUrl: url.replace("/s/", "/"), status: 200 }));
    await runTelegramWorker(db, load, quiet);
    const [row] = await db.select().from(bloggerStats).where(eq(bloggerStats.bloggerId, good.id));
    expect(row.error).toContain("немає публічного перегляду");
  });
});
