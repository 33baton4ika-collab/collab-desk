import { and, count, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db/client";
import { bloggerStats, bloggers, workspaces } from "@/db/schema";
import { StatsError, fetchTelegramStats, type ChannelStats } from "./telegram";
import { fetchYoutubeStats } from "./youtube";

export const REFRESH_LIMITS = { perWorkspacePerDay: 20, cooldownMinutes: 10 };

type Ws = { id: string };
type Result = { ok: true; stats: ChannelStats } | { ok: false; error: string };

/** Telegram handle from a normalized link; invite links have no public preview. */
export function telegramHandle(profileUrlNorm: string): string | null {
  const m = profileUrlNorm.match(/^t\.me\/([a-z0-9_]{4,64})$/i);
  return m ? m[1] : null;
}

/**
 * Refresh one blogger's stats now (the "оновити" button and the weekly YouTube cron).
 * Every attempt is stored: success as status "ok", failure as "failed" with a readable reason,
 * so a broken page shows up on the dashboard instead of silently keeping old numbers.
 */
export async function refreshBlogger(
  db: DB,
  ws: Ws,
  bloggerId: string,
  opts: { youtubeKey?: string; fetchImpl?: typeof fetch; now?: Date; enforceLimits?: boolean } = {},
): Promise<Result> {
  const now = opts.now ?? new Date();
  const [b] = await db.select().from(bloggers).where(and(eq(bloggers.id, bloggerId), eq(bloggers.workspaceId, ws.id))).limit(1);
  if (!b) return { ok: false, error: "Блогера не знайдено" };
  if (b.isSynthetic) return { ok: false, error: "Це синтетичний демо-профіль: такого каналу не існує, тож оновлювати нічого. Імпортуйте справжній канал, щоб спробувати." };
  if (b.platform === "instagram" || b.platform === "tiktok") {
    return { ok: false, error: "Instagram і TikTok не збираємо автоматично (правила платформ забороняють скрейпінг). Введіть цифри вручну." };
  }

  if (opts.enforceLimits !== false) {
    const since = new Date(now.getTime() - 86_400_000);
    const [[today], [recent]] = await Promise.all([
      db.select({ n: count() }).from(bloggerStats).innerJoin(bloggers, eq(bloggerStats.bloggerId, bloggers.id))
        .where(and(eq(bloggers.workspaceId, ws.id), ne(bloggerStats.source, "manual"), gte(bloggerStats.fetchedAt, since))),
      db.select({ n: count() }).from(bloggerStats)
        .where(and(eq(bloggerStats.bloggerId, b.id), ne(bloggerStats.source, "manual"), gte(bloggerStats.fetchedAt, new Date(now.getTime() - REFRESH_LIMITS.cooldownMinutes * 60_000)))),
    ]);
    if (recent.n > 0) return { ok: false, error: `Статистику щойно оновлено. Повторити можна через ${REFRESH_LIMITS.cooldownMinutes} хвилин.` };
    if (today.n >= REFRESH_LIMITS.perWorkspacePerDay) return { ok: false, error: `Ліміт ${REFRESH_LIMITS.perWorkspacePerDay} оновлень на добу вичерпано.` };
  }

  const source = b.platform === "youtube" ? ("youtube_api" as const) : ("telegram_scrape" as const);
  try {
    let stats: ChannelStats;
    if (b.platform === "youtube") {
      if (!opts.youtubeKey) throw new StatsError("ключ YouTube Data API не налаштовано", "config");
      stats = await fetchYoutubeStats(b.profileUrlNorm, opts.youtubeKey, opts.fetchImpl, now);
    } else {
      const handle = telegramHandle(b.profileUrlNorm);
      if (!handle) throw new StatsError("це посилання-запрошення: у таких каналів немає публічного перегляду", "private");
      stats = await fetchTelegramStats(handle, opts.fetchImpl, now);
    }
    await db.insert(bloggerStats).values({
      bloggerId: b.id, source, status: "ok", subscribers: stats.subscribers, avgViews: stats.avgViews,
      postsPerWeek: stats.postsPerWeek, recentTitles: stats.recentTitles, fetchedAt: now,
    });
    return { ok: true, stats };
  } catch (e) {
    const error = e instanceof StatsError ? e.message : "невідома помилка під час збору статистики";
    if (!(e instanceof StatsError)) console.error("[stats] unexpected", e);
    await db.insert(bloggerStats).values({ bloggerId: b.id, source, status: "failed", error, fetchedAt: now });
    return { ok: false, error: `Не вдалося оновити: ${error}` };
  }
}

export const manualStatsSchema = z.object({
  subscribers: z.coerce.number().int().min(0).max(2_000_000_000),
  avgViews: z.coerce.number().int().min(0).max(2_000_000_000).optional(),
  postsPerWeek: z.coerce.number().min(0).max(500).optional(),
});

/** Instagram / TikTok (and any correction): numbers typed by a person. */
export async function saveManualStats(db: DB, ws: Ws, bloggerId: string, input: Record<string, unknown>, now = new Date()) {
  const parsed = manualStatsSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Перевірте числа: підписники — ціле число від 0, перегляди й пости — невід’ємні." };
  const [b] = await db.select({ id: bloggers.id }).from(bloggers).where(and(eq(bloggers.id, bloggerId), eq(bloggers.workspaceId, ws.id))).limit(1);
  if (!b) return { ok: false as const, error: "Блогера не знайдено" };
  await db.insert(bloggerStats).values({ bloggerId, source: "manual", status: "ok", ...parsed.data, fetchedAt: now });
  return { ok: true as const };
}

/** Weekly cron: YouTube channels of real bloggers in team workspaces. Stops early if the quota runs out. */
export async function refreshYoutubeAll(db: DB, youtubeKey: string | undefined, now = new Date()) {
  if (!youtubeKey) return { refreshed: 0, failed: 0, skipped: "no key" };
  const targets = await db
    .select({ id: bloggers.id, workspaceId: bloggers.workspaceId })
    .from(bloggers)
    .innerJoin(workspaces, eq(bloggers.workspaceId, workspaces.id))
    .where(and(eq(workspaces.kind, "team"), eq(bloggers.platform, "youtube"), eq(bloggers.isSynthetic, false), inArray(bloggers.status, ["new", "message_ready", "sent", "opened", "replied", "agreed", "published"])))
    .orderBy(desc(bloggers.updatedAt))
    .limit(1000); // 3 units each → well inside 10 000/day
  let refreshed = 0;
  let failed = 0;
  for (const t of targets) {
    const r = await refreshBlogger(db, { id: t.workspaceId }, t.id, { youtubeKey, now, enforceLimits: false });
    if (r.ok) refreshed++;
    else {
      failed++;
      if (r.error.includes("квоту")) break;
    }
  }
  return { refreshed, failed };
}
