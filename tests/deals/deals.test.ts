import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bloggers, deals, workspaces } from "@/db/schema";
import { generateDemo } from "@/lib/demo/generate";
import { insertDemo } from "@/lib/demo/insert";
import { cpm, moneyOverview, parseDeal, saveDeal, workspaceCpm } from "@/lib/deals/deals";
import { createTestDb } from "../helpers/db";

const empty = { fee: "", payment: "unpaid", integrationUrl: "", views: "", publishedOn: "", note: "" };

describe("deal input", () => {
  it("reads sums the way people type them", () => {
    const r = parseDeal({ ...empty, fee: "12 000 грн", views: "45 300", integrationUrl: "youtube.com/watch?v=x", publishedOn: "2026-12-01", payment: "paid" });
    expect(r).toMatchObject({ ok: true, value: { fee: 12000, views: 45300, integrationUrl: "https://youtube.com/watch?v=x", payment: "paid" } });
  });
  it("explains bad input instead of saving it", () => {
    expect(parseDeal({ ...empty, fee: "дорого" })).toMatchObject({ ok: false, error: expect.stringContaining("Гонорар") });
    expect(parseDeal({ ...empty, integrationUrl: "не посилання" })).toMatchObject({ ok: false });
    expect(parseDeal({ ...empty, payment: "maybe" })).toMatchObject({ ok: false });
  });
  it("cost per 1000 views needs both numbers", () => {
    expect(cpm(10_000, 20_000)).toBe(500);
    expect(cpm(10_000, null)).toBeNull();
  });
});

describe("deals in the demo and on the money page", () => {
  it("every agreed or published demo blogger has a deal; published ones have views", () => {
    const d = generateDemo({ now: new Date("2026-12-12T10:00:00Z"), workspaceId: "00000000-0000-4000-8000-000000000001" });
    const target = d.bloggers.filter((b) => b.status === "agreed" || b.status === "published");
    expect(d.deals).toHaveLength(target.length);
    for (const x of d.deals) {
      const b = target.find((t) => t.id === x.bloggerId)!;
      expect(x.fee).toBeGreaterThanOrEqual(1500);
      expect(!!x.views).toBe(b.status === "published");
    }
  });

  it("totals add up and groups are cheapest first", async () => {
    const db = await createTestDb();
    const [ws] = await db.insert(workspaces).values({ kind: "demo", name: "W" }).returning();
    await insertDemo(db, generateDemo({ now: new Date("2026-12-12T10:00:00Z"), workspaceId: ws.id }));
    const m = await moneyOverview(db, ws.id);
    const all = await db.select().from(deals);
    expect(m.totals.deals).toBe(all.length);
    expect(m.totals.budget).toBe(all.reduce((a, x) => a + (x.fee ?? 0), 0));
    expect(m.totals.paid + m.totals.prepaid + m.totals.unpaid).toBe(m.totals.budget);
    const cpms = m.byNiche.map((g) => g.cpm ?? Infinity);
    expect([...cpms].sort((a, b) => a - b)).toEqual(cpms);
    expect(await workspaceCpm(db, ws.id)).toBe(m.totals.cpm);
  });

  it("the backfill gives old sandboxes the same deals shape (agreed/published only, views only when published)", async () => {
    const db = await createTestDb();
    const [ws] = await db.insert(workspaces).values({ kind: "demo", name: "W" }).returning();
    await insertDemo(db, generateDemo({ now: new Date("2026-12-12T10:00:00Z"), workspaceId: ws.id }));
    const before = (await db.select().from(deals)).length;
    await db.delete(deals);
    await db.execute(sql.raw(readFileSync(new URL("../../drizzle/0008_demo_deals_backfill.sql", import.meta.url), "utf8")));
    const after = await db.select({ fee: deals.fee, views: deals.views, status: bloggers.status }).from(deals).innerJoin(bloggers, sql`${bloggers.id} = ${deals.bloggerId}`);
    expect(after).toHaveLength(before);
    for (const r of after) {
      expect(r.fee).toBeGreaterThanOrEqual(1500);
      expect(!!r.views).toBe(r.status === "published");
    }
  });

  it("saving twice updates the same deal, and another sandbox cannot touch it", async () => {
    const db = await createTestDb();
    const [ws] = await db.insert(workspaces).values({ kind: "demo", name: "W" }).returning();
    const [other] = await db.insert(workspaces).values({ kind: "demo", name: "O" }).returning();
    const [b] = await db
      .insert(bloggers)
      .values({ workspaceId: ws.id, name: "Оля", handle: "o", handleNorm: "o", platform: "telegram", profileUrl: "https://t.me/o", profileUrlNorm: "t.me/o", status: "agreed" })
      .returning();
    expect(await saveDeal(db, ws.id, b.id, { ...empty, fee: "8000" })).toEqual({ ok: true });
    expect(await saveDeal(db, ws.id, b.id, { ...empty, fee: "9000", views: "30000", payment: "paid" })).toEqual({ ok: true });
    expect(await saveDeal(db, other.id, b.id, { ...empty, fee: "1" })).toMatchObject({ ok: false });
    const rows = await db.select().from(deals);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ fee: 9000, views: 30000, payment: "paid" });
  });
});

describe("plural", () => {
  it("follows Ukrainian rules", async () => {
    const { plural } = await import("@/lib/format");
    const f: [string, string, string] = ["угода", "угоди", "угод"];
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map((n) => plural(n, f))).toEqual(["угода", "угоди", "угод", "угод", "угод", "угода", "угоди", "угод", "угод"]);
  });
});
