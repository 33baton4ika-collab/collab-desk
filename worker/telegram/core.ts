import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "../../src/db/client";
import { bloggerStats, bloggers, workspaces } from "../../src/db/schema";
import { telegramHandle } from "../../src/lib/stats/refresh";
import { StatsError, parseTelegramPreview } from "../../src/lib/stats/telegram";

/** What the worker needs from a browser. Playwright in production, a fake in tests. */
export type PageLoader = (url: string) => Promise<{ html: string; finalUrl: string; status: number | null }>;

export type WorkerOptions = {
  now?: Date;
  /** pause between channels, ms: random in [min, max] — be polite to t.me */
  pause?: { min: number; max: number };
  retries?: number;
  maxChannels?: number;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
};

const STALE_DAYS = 6;

/** Real Telegram channels of team workspaces whose stats are older than a week (or missing). */
export async function pickTargets(db: DB, now: Date, limit: number) {
  const rows = await db
    .select({ id: bloggers.id, profileUrlNorm: bloggers.profileUrlNorm })
    .from(bloggers)
    .innerJoin(workspaces, eq(bloggers.workspaceId, workspaces.id))
    .where(and(eq(workspaces.kind, "team"), eq(bloggers.platform, "telegram"), eq(bloggers.isSynthetic, false)));
  if (!rows.length) return [];
  const last = await db
    .selectDistinctOn([bloggerStats.bloggerId], { bloggerId: bloggerStats.bloggerId, fetchedAt: bloggerStats.fetchedAt })
    .from(bloggerStats)
    .where(and(inArray(bloggerStats.bloggerId, rows.map((r) => r.id)), inArray(bloggerStats.source, ["telegram_scrape"])))
    .orderBy(bloggerStats.bloggerId, desc(bloggerStats.fetchedAt));
  const lastBy = new Map(last.map((l) => [l.bloggerId, l.fetchedAt.getTime()]));
  return rows
    .filter((r) => (lastBy.get(r.id) ?? 0) < now.getTime() - STALE_DAYS * 86_400_000)
    .map((r) => ({ id: r.id, handle: telegramHandle(r.profileUrlNorm) }))
    .slice(0, limit);
}

/**
 * Scrape public previews one by one with pauses and retries. A channel that cannot be parsed gets
 * a "failed" row with the reason (the dashboard shows it); the run itself never crashes on one channel.
 * If t.me starts rate-limiting, the run stops early instead of hammering it.
 */
export async function runTelegramWorker(db: DB, load: PageLoader, o: WorkerOptions = {}) {
  const now = o.now ?? new Date();
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const log = o.log ?? console.log;
  const pause = o.pause ?? { min: 3000, max: 6000 };
  const retries = o.retries ?? 2;
  const targets = await pickTargets(db, now, o.maxChannels ?? 200);
  const summary = { channels: targets.length, ok: 0, failed: 0, stoppedEarly: false };

  for (const [i, t] of targets.entries()) {
    if (i > 0) await sleep(pause.min + Math.random() * (pause.max - pause.min));
    let result: { ok: true; stats: ReturnType<typeof parseTelegramPreview> } | { ok: false; error: StatsError } | null = null;

    for (let attempt = 0; attempt <= retries && !result; attempt++) {
      try {
        if (!t.handle) throw new StatsError("посилання-запрошення без публічного перегляду", "private");
        const page = await load(`https://t.me/s/${t.handle}`);
        if (page.status === 429) throw new StatsError("t.me обмежив запити", "blocked");
        if (!page.finalUrl.includes("/s/")) throw new StatsError("немає публічного перегляду t.me/s: канал не існує, приватний, або це група чи особистий акаунт", "private");
        result = { ok: true, stats: parseTelegramPreview(page.html, now) };
      } catch (e) {
        const err = e instanceof StatsError ? e : new StatsError(`помилка браузера: ${(e as Error).message}`, "network");
        const retryable = err.kind === "network" && attempt < retries;
        if (retryable) {
          log(`  retry ${attempt + 1} for ${t.handle}: ${err.message}`);
          await sleep(10_000 * (attempt + 1)); // back off
          continue;
        }
        result = { ok: false, error: err };
      }
    }

    if (!result) continue; // unreachable: every attempt either sets a result or retries
    if (result.ok) {
      const s = result.stats;
      await db.insert(bloggerStats).values({ bloggerId: t.id, source: "telegram_scrape", status: "ok", subscribers: s.subscribers, avgViews: s.avgViews, postsPerWeek: s.postsPerWeek, recentTitles: s.recentTitles, fetchedAt: now });
      summary.ok++;
      log(`ok     ${t.handle}: ${s.subscribers} subscribers`);
    } else {
      await db.insert(bloggerStats).values({ bloggerId: t.id, source: "telegram_scrape", status: "failed", error: result.error.message, fetchedAt: now });
      summary.failed++;
      log(`failed ${t.handle}: ${result.error.message}`);
      if (result.error.kind === "blocked") {
        summary.stoppedEarly = true;
        log("t.me is rate-limiting: stopping this run");
        break;
      }
    }
  }
  return summary;
}
