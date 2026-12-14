import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db/client";
import { PAYMENT_STATUSES, bloggerStats, bloggers, deals, type PaymentStatus, type Platform } from "@/db/schema";
import { SIZE_BUCKETS, sizeBucket } from "@/lib/demo/content";
import { nicheLabel } from "@/lib/messages/render";

export const PAYMENT_LABEL: Record<PaymentStatus, string> = { unpaid: "Не оплачено", prepaid: "Передоплата", paid: "Оплачено" };

/** Cost per 1000 views, UAH. Null until both the fee and the views are known. */
export function cpm(fee: number | null | undefined, views: number | null | undefined): number | null {
  return fee && views ? Math.round((fee / views) * 1000) : null;
}

export type DealInput = {
  fee: string; payment: string; integrationUrl: string; views: string; publishedOn: string; note: string;
};

const num = (s: string) => {
  const t = s.replace(/[\s ₴]|грн/gi, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : NaN;
};

/** Check what a person typed; every problem becomes a readable message. */
export function parseDeal(i: DealInput):
  | { ok: true; value: { fee: number | null; payment: PaymentStatus; integrationUrl: string | null; views: number | null; publishedOn: string | null; note: string | null } }
  | { ok: false; error: string } {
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
  return { ok: true, value: { fee, payment: i.payment as PaymentStatus, integrationUrl: url, views, publishedOn, note } };
}

export async function saveDeal(db: DB, workspaceId: string, bloggerId: string, input: DealInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = parseDeal(input);
  if (!p.ok) return p;
  const [b] = await db.select({ id: bloggers.id }).from(bloggers).where(and(eq(bloggers.id, bloggerId), eq(bloggers.workspaceId, workspaceId))).limit(1);
  if (!b) return { ok: false, error: "Блогера не знайдено" };
  const now = new Date();
  await db
    .insert(deals)
    .values({ workspaceId, bloggerId, ...p.value, updatedAt: now })
    .onConflictDoUpdate({ target: deals.bloggerId, set: { ...p.value, updatedAt: now } });
  return { ok: true };
}

export type Group = { key: string; label: string; n: number; published: number; fee: number; views: number; cpm: number | null };

/** Money across all deals: totals, and cost per 1000 views by niche, audience size and platform. */
export async function moneyOverview(db: DB, workspaceId: string) {
  const rows = await db
    .select({
      id: deals.id, bloggerId: deals.bloggerId, fee: deals.fee, payment: deals.payment, views: deals.views, url: deals.integrationUrl,
      publishedOn: deals.publishedOn, name: bloggers.name, handle: bloggers.handle, platform: bloggers.platform, niche: bloggers.niche, status: bloggers.status,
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
    .map((r) => ({ ...r, subscribers: subs.get(r.bloggerId) ?? null, cpm: cpm(r.fee, r.views) }))
    .sort((a, b) => (a.cpm ?? Infinity) - (b.cpm ?? Infinity) || (b.fee ?? 0) - (a.fee ?? 0));

  const sum = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);
  const done = list.filter((r) => r.fee && r.views);
  const totals = {
    deals: list.length,
    budget: sum(list.map((r) => r.fee)),
    paid: sum(list.filter((r) => r.payment === "paid").map((r) => r.fee)),
    prepaid: sum(list.filter((r) => r.payment === "prepaid").map((r) => r.fee)),
    unpaid: sum(list.filter((r) => r.payment === "unpaid").map((r) => r.fee)),
    published: list.filter((r) => r.views).length,
    views: sum(list.map((r) => r.views)),
    cpm: cpm(sum(done.map((r) => r.fee)), sum(done.map((r) => r.views))),
  };

  function group(key: (r: (typeof list)[number]) => string | null, label: (k: string) => string, order?: string[]): Group[] {
    const m = new Map<string, Group>();
    for (const r of list) {
      const k = key(r);
      if (!k) continue;
      const g = m.get(k) ?? { key: k, label: label(k), n: 0, published: 0, fee: 0, views: 0, cpm: null };
      g.n++;
      if (r.fee && r.views) {
        g.published++;
        g.fee += r.fee;
        g.views += r.views;
      }
      m.set(k, g);
    }
    const out = [...m.values()].map((g) => ({ ...g, cpm: cpm(g.fee, g.views) }));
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
