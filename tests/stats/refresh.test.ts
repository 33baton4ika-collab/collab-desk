import { readFileSync } from "node:fs";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DB } from "@/db/client";
import { bloggerStats, bloggers, workspaces, type Platform } from "@/db/schema";
import { REFRESH_LIMITS, refreshBlogger, saveManualStats, telegramHandle } from "@/lib/stats/refresh";
import { createTestDb } from "../helpers/db";

const NOW = new Date("2026-12-13T09:00:00Z");
const page = readFileSync(new URL("./fixtures/tme-channel.html", import.meta.url), "utf8");
let db: DB;
let ws: { id: string };

async function blogger(platform: Platform, url: string, extra: Partial<typeof bloggers.$inferInsert> = {}) {
  const h = url.split("/").pop()!.replace("@", "");
  const [b] = await db.insert(bloggers).values({ workspaceId: ws.id, name: "Б", handle: h, handleNorm: h, platform, profileUrl: `https://${url}`, profileUrlNorm: url, ...extra }).returning();
  return b;
}

beforeEach(async () => {
  db = await createTestDb();
  [ws] = await db.insert(workspaces).values({ kind: "demo", name: "W" }).returning({ id: workspaces.id });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("refreshBlogger", () => {
  it("Telegram: fetches t.me/s, stores an ok row", async () => {
    const b = await blogger("telegram", "t.me/real_channel");
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response(page));
    const r = await refreshBlogger(db, ws, b.id, { fetchImpl: f, now: NOW });
    expect(r).toMatchObject({ ok: true, stats: { subscribers: 23_400 } });
    const [row] = await db.select().from(bloggerStats).where(eq(bloggerStats.bloggerId, b.id));
    expect(row).toMatchObject({ source: "telegram_scrape", status: "ok", subscribers: 23_400 });
  });

  it("a failed page is stored as 'failed' with a reason, so the dashboard shows it", async () => {
    const b = await blogger("telegram", "t.me/real_channel");
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response("<html>new markup</html>"));
    const r = await refreshBlogger(db, ws, b.id, { fetchImpl: f, now: NOW });
    expect(r.ok).toBe(false);
    const [row] = await db.select().from(bloggerStats).where(eq(bloggerStats.bloggerId, b.id));
    expect(row).toMatchObject({ status: "failed", error: "не вдалося розпізнати кількість підписників на t.me/s" });
  });

  it("never scrapes synthetic demo profiles, Instagram or TikTok", async () => {
    const f = vi.fn<typeof fetch>();
    const synth = await blogger("telegram", "t.me/demo_fake", { isSynthetic: true });
    const ig = await blogger("instagram", "instagram.com/someone");
    const tt = await blogger("tiktok", "tiktok.com/@someone");
    for (const b of [synth, ig, tt]) expect((await refreshBlogger(db, ws, b.id, { fetchImpl: f, now: NOW })).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
    expect(await db.$count(bloggerStats)).toBe(0);
  });

  it("YouTube without a key explains it and records the failure", async () => {
    const b = await blogger("youtube", "youtube.com/@real");
    const r = await refreshBlogger(db, ws, b.id, { now: NOW });
    expect(r).toEqual({ ok: false, error: "Не вдалося оновити: ключ YouTube Data API не налаштовано" });
  });

  it(`has a ${REFRESH_LIMITS.cooldownMinutes}-minute cooldown per blogger`, async () => {
    const b = await blogger("telegram", "t.me/real_channel");
    const f = vi.fn<typeof fetch>().mockImplementation(async () => new Response(page));
    await refreshBlogger(db, ws, b.id, { fetchImpl: f, now: NOW });
    const again = await refreshBlogger(db, ws, b.id, { fetchImpl: f, now: new Date(NOW.getTime() + 60_000) });
    expect(again.ok).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("refuses another workspace's blogger", async () => {
    const b = await blogger("telegram", "t.me/real_channel");
    const [other] = await db.insert(workspaces).values({ kind: "demo", name: "O" }).returning({ id: workspaces.id });
    expect(await refreshBlogger(db, other, b.id, { now: NOW })).toEqual({ ok: false, error: "Блогера не знайдено" });
  });
});

describe("manual stats and helpers", () => {
  it("validates and stores numbers typed by a person", async () => {
    const b = await blogger("instagram", "instagram.com/someone");
    expect(await saveManualStats(db, ws, b.id, { subscribers: "-5" })).toMatchObject({ ok: false });
    expect(await saveManualStats(db, ws, b.id, { subscribers: "15400", avgViews: "2100", postsPerWeek: "3.5" }, NOW)).toEqual({ ok: true });
    const [row] = await db.select().from(bloggerStats).where(and(eq(bloggerStats.bloggerId, b.id), eq(bloggerStats.source, "manual")));
    expect(row).toMatchObject({ subscribers: 15_400, avgViews: 2100, postsPerWeek: 3.5 });
  });

  it("extracts Telegram handles and rejects invite links", () => {
    expect(telegramHandle("t.me/olga_cooks")).toBe("olga_cooks");
    expect(telegramHandle("t.me/+AbCdEf")).toBeNull();
  });
});
