import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bloggers, deals, workspaces } from "@/db/schema";
import { generateDemo } from "@/lib/demo/generate";
import { insertDemo } from "@/lib/demo/insert";
import { cpm, moneyForPeriod, moneyOverview, parseDeal, saveDeal, workspaceCpm } from "@/lib/deals/deals";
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

describe("promo codes and payback", () => {
  it("makes readable codes from the brand and the blogger", async () => {
    const { promoCodeFor } = await import("@/lib/deals/math");
    expect(promoCodeFor("«Тиша»", "demo_olena_food_12")).toBe("TYSHA-OLENA12");
    expect(promoCodeFor("«Тиша»", "@olga.cooks")).toBe("TYSHA-OLGACOOKS");
    expect(promoCodeFor("Кава", "louisesomewhere")).toBe("KAVA-LOUISESOMEWH");
  });

  it("payback, profit and cost per buyer", async () => {
    const { romi, profit, costPerOrder, fmtRomi } = await import("@/lib/deals/math");
    expect(romi(10_000, 15_000)).toBeCloseTo(0.5);
    expect(fmtRomi(romi(10_000, 6_000)!)).toBe("−40%");
    expect(profit(10_000, 0)).toBe(-10_000);
    expect(costPerOrder(10_000, 40)).toBe(250);
    expect(romi(10_000, null)).toBeNull();
  });

  it("demo: every deal has a unique code; published ones have sales, some do not pay off", () => {
    const d = generateDemo({ now: new Date("2026-12-12T10:00:00Z"), workspaceId: "00000000-0000-4000-8000-000000000001" });
    const codes = d.deals.map((x) => x.promoCode);
    expect(new Set(codes).size).toBe(codes.length);
    const sold = d.deals.filter((x) => x.views);
    expect(sold.every((x) => x.revenue !== null && x.revenue !== undefined && x.orders !== null)).toBe(true);
    expect(d.deals.filter((x) => !x.views).every((x) => x.revenue == null)).toBe(true);
    const losing = sold.filter((x) => x.revenue! < x.fee!).length;
    expect(losing).toBeGreaterThan(0);
    expect(losing).toBeLessThan(sold.length / 2);
  });

  it("saving without a code creates one, and a taken code is refused", async () => {
    const db = await createTestDb();
    const [ws] = await db.insert(workspaces).values({ kind: "demo", name: "W" }).returning();
    const mk = (h: string) =>
      db.insert(bloggers).values({ workspaceId: ws.id, name: h, handle: h, handleNorm: h, platform: "telegram", profileUrl: `https://t.me/${h}`, profileUrlNorm: `t.me/${h}`, status: "agreed" }).returning();
    const [[a], [b]] = await Promise.all([mk("olga"), mk("ira")]);
    expect(await saveDeal(db, ws.id, a.id, { ...empty, fee: "5000" })).toEqual({ ok: true });
    const [da] = await db.select().from(deals);
    expect(da.promoCode).toMatch(/^[A-Z]+-OLGA$/);
    expect(await saveDeal(db, ws.id, b.id, { ...empty, fee: "5000", promoCode: da.promoCode! })).toMatchObject({ ok: false, error: expect.stringContaining("інший блогер") });
    expect(await saveDeal(db, ws.id, a.id, { ...empty, fee: "5000", promoCode: da.promoCode!, orders: "10", revenue: "9 000" })).toEqual({ ok: true });
    const m = await moneyOverview(db, ws.id);
    expect(m.totals).toMatchObject({ revenue: 9000, profit: 4000, sold: 1, paidOff: 1 });
  });

  it("the promo backfill fills old sandboxes the same way", async () => {
    const db = await createTestDb();
    const [ws] = await db.insert(workspaces).values({ kind: "demo", name: "W" }).returning();
    await insertDemo(db, generateDemo({ now: new Date("2026-12-12T10:00:00Z"), workspaceId: ws.id }));
    await db.update(deals).set({ promoCode: null, orders: null, revenue: null });
    for (const stmt of readFileSync(new URL("../../drizzle/0010_demo_promo_backfill.sql", import.meta.url), "utf8").split("--> statement-breakpoint")) {
      await db.execute(sql.raw(stmt));
    }
    const rows = await db.select().from(deals);
    expect(rows.every((r) => /^TYSHA-[A-Z0-9]+$/.test(r.promoCode ?? ""))).toBe(true);
    expect(new Set(rows.map((r) => r.promoCode)).size).toBe(rows.length);
    expect(rows.filter((r) => r.views).every((r) => r.revenue !== null && r.orders !== null)).toBe(true);
    expect(rows.filter((r) => !r.views).every((r) => r.revenue === null)).toBe(true);
  });
});

describe("money for the weekly report", () => {
  it("counts only integrations that came out in the week, and the totals over all time", async () => {
    const db = await createTestDb();
    const [ws] = await db.insert(workspaces).values({ kind: "demo", name: "W" }).returning();
    await insertDemo(db, generateDemo({ now: new Date("2026-12-12T10:00:00Z"), workspaceId: ws.id }));
    const all = await db.select().from(deals);
    const days = all.map((d) => d.publishedOn).filter(Boolean).sort() as string[];
    const last = days.at(-1)!;
    const from = new Date(Date.parse(`${last}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
    const m = await moneyForPeriod(db, ws.id, from, last);
    const inWeek = all.filter((d) => d.publishedOn && d.publishedOn >= from && d.publishedOn <= last);
    expect(m.week.published).toBe(inWeek.length);
    expect(m.week.fees).toBe(inWeek.reduce((a, d) => a + (d.fee ?? 0), 0));
    expect(m.total.sold).toBe(all.filter((d) => d.revenue !== null).length);
  });
});
