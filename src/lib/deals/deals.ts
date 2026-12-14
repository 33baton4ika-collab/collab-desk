import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db/client";
import { PAYMENT_STATUSES, bloggerStats, bloggers, deals, type PaymentStatus, type Platform } from "@/db/schema";
import { SIZE_BUCKETS, sizeBucket } from "@/lib/demo/content";
import { DEMO_BRAND } from "@/lib/demo/content";
import { nicheLabel } from "@/lib/messages/render";
import { cpm, promoCodeFor, romi } from "./math";

export const PAYMENT_LABEL: Record<PaymentStatus, string> = { unpaid: "Не оплачено", prepaid: "Передоплата", paid: "Оплачено" };

export { cpm, costPerOrder, fmtRomi, profit, promoCodeFor, romi } from "./math";

export type DealInput = {
  fee: string; payment: string; integrationUrl: string; views: string; publishedOn: string; note: string;
  promoCode?: string; orders?: string; revenue?: string;
};

type DealValue = {
  fee: number | null; payment: PaymentStatus; integrationUrl: string | null; views: number | null; publishedOn: string | null; note: string | null;
  promoCode: string | null; orders: number | null; revenue: number | null;
};

const num = (s: string) => {
  const t = s.replace(/[\s ₴]|грн/gi, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : NaN;
};

/** Check what a person typed; every problem becomes a readable message. */
export function parseDeal(i: DealInput): { ok: true; value: DealValue } | { ok: false; error: string } {
  const fee = num(i.fee);
  if (Number.isNaN(fee) || (fee ?? 0) > 100_000_000) return { ok: false, error: "Гонорар: введіть суму числом, наприклад 12000" };
  const views = num(i.views);
  if (Number.isNaN(views) || (views ?? 0) > 2_000_000_000) return { ok: false, error: "Перегляди: введіть число, наприклад 45000" };
  if (!(PAYMENT_STATUSES as readonly string[]).includes(i.payment)) return { ok: false, error: "Оберіть статус оплати" };
  let url: string | null = i.integrationUrl.trim() || null;
  if (url) {
    try {
      const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
      if (!u.hostname.includes(".")) throw new Error();
      url = u.toString();
    } catch {
      return { ok: false, error: "Посилання на інтеграцію має бути адресою, наприклад youtube.com/watch?v=…" };
    }
  }
  const publishedOn = i.publishedOn.trim() || null;
  if (publishedOn && !/^\d{4}-\d{2}-\d{2}$/.test(publishedOn)) return { ok: false, error: "Дата виходу у форматі РРРР-ММ-ДД" };
  const note = i.note.trim().slice(0, 500) || null;
  const orders = num(i.orders ?? "");
  if (Number.isNaN(orders) || (orders ?? 0) > 10_000_000) return { ok: false, error: "Замовлення: введіть число, наприклад 34" };
  const revenue = num(i.revenue ?? "");
  if (Number.isNaN(revenue) || (revenue ?? 0) > 2_000_000_000) return { ok: false, error: "Виручка: введіть суму числом, наприклад 48000" };
  if (orders === 0 && revenue) return { ok: false, error: "Є виручка, але 0 замовлень: перевірте цифри" };
  const promoCode = (i.promoCode ?? "").trim().toUpperCase().replace(/\s+/g, "") || null;
  if (promoCode && !/^[A-Z0-9_-]{3,30}$/.test(promoCode)) return { ok: false, error: "Промокод: 3–30 символів, латиниця, цифри, дефіс" };
  return { ok: true, value: { fee, payment: i.payment as PaymentStatus, integrationUrl: url, views, publishedOn, note, promoCode, orders, revenue } };
}

export async function saveDeal(db: DB, workspaceId: string, bloggerId: string, input: DealInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = parseDeal(input);
  if (!p.ok) return p;
  const [b] = await db.select({ id: bloggers.id, handle: bloggers.handle }).from(bloggers).where(and(eq(bloggers.id, bloggerId), eq(bloggers.workspaceId, workspaceId))).limit(1);
  if (!b) return { ok: false, error: "Блогера не знайдено" };
  // a promo code is made automatically and must be unique within the workspace (the shop tells sales apart by it)
  const taken = new Set(
    (await db.select({ code: deals.promoCode, bloggerId: deals.bloggerId }).from(deals).where(eq(deals.workspaceId, workspaceId)))
      .filter((r) => r.bloggerId !== bloggerId && r.code)
      .map((r) => r.code!),
  );
  if (p.value.promoCode && taken.has(p.value.promoCode)) return { ok: false, error: `Промокод ${p.value.promoCode} уже має інший блогер` };
  if (!p.value.promoCode) {
    const base = promoCodeFor(process.env.BRAND_NAME || DEMO_BRAND, b.handle);
    let code = base;
    for (let k = 2; taken.has(code); k++) code = `${base}${k}`;
    p.value.promoCode = code;
  }
  const now = new Date();
  await db
    .insert(deals)
    .values({ workspaceId, bloggerId, ...p.value, updatedAt: now })
    .onConflictDoUpdate({ target: deals.bloggerId, set: { ...p.value, updatedAt: now } });
  return { ok: true };
}

export type Group = {
  key: string; label: string; n: number; published: number; fee: number; views: number; cpm: number | null;
  /** deals with promo-code sales known: their fees, orders and revenue, and the payback */
  sold: number; salesFee: number; orders: number; revenue: number; romi: number | null;
};

/** Money across all deals: spend, promo-code sales and payback; cost per 1000 views and payback by niche, audience size and platform. */
export async function moneyOverview(db: DB, workspaceId: string) {
  const rows = await db
    .select({
      id: deals.id, bloggerId: deals.bloggerId, fee: deals.fee, payment: deals.payment, views: deals.views, url: deals.integrationUrl,
      publishedOn: deals.publishedOn, promoCode: deals.promoCode, orders: deals.orders, revenue: deals.revenue, name: bloggers.name, handle: bloggers.handle, platform: bloggers.platform, niche: bloggers.niche, status: bloggers.status,
    })
    .from(deals)
    .innerJoin(bloggers, eq(deals.bloggerId, bloggers.id))
    .where(eq(deals.workspaceId, workspaceId));

  const ids = rows.map((r) => r.bloggerId);
  const stats = ids.length
    ? await db
        .selectDistinctOn([bloggerStats.bloggerId], { bloggerId: bloggerStats.bloggerId, subscribers: bloggerStats.subscribers })
        .from(bloggerStats)
        .where(and(inArray(bloggerStats.bloggerId, ids), eq(bloggerStats.status, "ok")))
        .orderBy(bloggerStats.bloggerId, desc(bloggerStats.fetchedAt))
    : [];
  const subs = new Map(stats.map((s) => [s.bloggerId, s.subscribers]));

  const list = rows
    .map((r) => ({ ...r, subscribers: subs.get(r.bloggerId) ?? null, cpm: cpm(r.fee, r.views), romi: romi(r.fee, r.revenue) }))
    .sort((a, b) => (b.romi ?? -Infinity) - (a.romi ?? -Infinity) || (a.cpm ?? Infinity) - (b.cpm ?? Infinity) || (b.fee ?? 0) - (a.fee ?? 0));

  const sum = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);
  const done = list.filter((r) => r.fee && r.views);
  const sold = list.filter((r) => r.fee && r.revenue !== null);
  const totals = {
    deals: list.length,
    budget: sum(list.map((r) => r.fee)),
    paid: sum(list.filter((r) => r.payment === "paid").map((r) => r.fee)),
    prepaid: sum(list.filter((r) => r.payment === "prepaid").map((r) => r.fee)),
    unpaid: sum(list.filter((r) => r.payment === "unpaid").map((r) => r.fee)),
    published: list.filter((r) => r.views).length,
    views: sum(list.map((r) => r.views)),
    cpm: cpm(sum(done.map((r) => r.fee)), sum(done.map((r) => r.views))),
    sold: sold.length,
    salesFee: sum(sold.map((r) => r.fee)),
    orders: sum(sold.map((r) => r.orders)),
    revenue: sum(sold.map((r) => r.revenue)),
    profit: sum(sold.map((r) => r.revenue)) - sum(sold.map((r) => r.fee)),
    romi: romi(sum(sold.map((r) => r.fee)), sum(sold.map((r) => r.revenue))),
    paidOff: sold.filter((r) => (r.romi ?? -1) >= 0).length,
  };

  function group(key: (r: (typeof list)[number]) => string | null, label: (k: string) => string, order?: string[]): Group[] {
    const m = new Map<string, Group>();
    for (const r of list) {
      const k = key(r);
      if (!k) continue;
      const g = m.get(k) ?? { key: k, label: label(k), n: 0, published: 0, fee: 0, views: 0, cpm: null, sold: 0, salesFee: 0, orders: 0, revenue: 0, romi: null };
      g.n++;
      if (r.fee && r.views) {
        g.published++;
        g.fee += r.fee;
        g.views += r.views;
      }
      if (r.fee && r.revenue !== null) {
        g.sold++;
        g.salesFee += r.fee;
        g.orders += r.orders ?? 0;
        g.revenue += r.revenue;
      }
      m.set(k, g);
    }
    const out = [...m.values()].map((g) => ({ ...g, cpm: cpm(g.fee, g.views), romi: romi(g.salesFee, g.revenue) }));
    return order
      ? out.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
      : out.sort((a, b) => (a.cpm ?? Infinity) - (b.cpm ?? Infinity));
  }

  const PLATFORM: Record<Platform, string> = { telegram: "Telegram", youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok" };
  return {
    list,
    totals,
    bySize: group((r) => (r.subscribers ? sizeBucket(r.subscribers) : null), (k) => SIZE_BUCKETS.find((b) => b.key === k)!.label, SIZE_BUCKETS.map((b) => b.key)),
    byNiche: group((r) => r.niche, (k) => nicheLabel(k)),
    byPlatform: group((r) => r.platform, (k) => PLATFORM[k as Platform]),
  };
}

/** Average cost per 1000 views over every finished integration in the workspace: the yardstick on a blogger's page. */
export async function workspaceCpm(db: DB, workspaceId: string): Promise<number | null> {
  const rows = await db.select({ fee: deals.fee, views: deals.views }).from(deals).where(eq(deals.workspaceId, workspaceId));
  const done = rows.filter((r) => r.fee && r.views);
  return cpm(done.reduce((a, r) => a + r.fee!, 0), done.reduce((a, r) => a + r.views!, 0));
}

/** Money of the integrations that came out between two days (inclusive): for the weekly report. */
export async function moneyForPeriod(db: DB, workspaceId: string, fromDay: string, toDay: string) {
  const rows = await db
    .select({ fee: deals.fee, views: deals.views, orders: deals.orders, revenue: deals.revenue, publishedOn: deals.publishedOn, name: bloggers.name, bloggerId: deals.bloggerId })
    .from(deals)
    .innerJoin(bloggers, eq(deals.bloggerId, bloggers.id))
    .where(eq(deals.workspaceId, workspaceId));
  const inWeek = rows.filter((r) => r.publishedOn && r.publishedOn >= fromDay && r.publishedOn <= toDay);
  const sum = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);
  const sold = inWeek.filter((r) => r.fee && r.revenue !== null);
  const allSold = rows.filter((r) => r.fee && r.revenue !== null);
  const ranked = sold.map((r) => ({ ...r, romi: romi(r.fee, r.revenue)! })).sort((a, b) => b.romi - a.romi);
  return {
    week: {
      published: inWeek.length,
      fees: sum(inWeek.map((r) => r.fee)),
      views: sum(inWeek.map((r) => r.views)),
      orders: sum(sold.map((r) => r.orders)),
      revenue: sum(sold.map((r) => r.revenue)),
      romi: romi(sum(sold.map((r) => r.fee)), sum(sold.map((r) => r.revenue))),
      best: ranked[0] ?? null,
      worst: ranked.length > 1 ? ranked[ranked.length - 1] : null,
    },
    total: {
      budget: sum(rows.map((r) => r.fee)),
      revenue: sum(allSold.map((r) => r.revenue)),
      romi: romi(sum(allSold.map((r) => r.fee)), sum(allSold.map((r) => r.revenue))),
      paidOff: allSold.filter((r) => (r.revenue ?? 0) >= (r.fee ?? 0)).length,
      sold: allSold.length,
    },
  };
}
