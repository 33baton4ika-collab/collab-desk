import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggerStats, bloggers, followupTasks, messages, statusHistory } from "@/db/schema";
import { computeFunnel } from "@/lib/funnel/compute";
import { weekStats } from "@/lib/telegram/summary";
import { DEFAULT_TZ, addDays, isoDay } from "@/lib/time";

const WEEKS = 8;

/** Counts per 7-day window, oldest first; the last window ends now. */
export function weeklyCounts(times: Date[], now: Date, weeks = WEEKS): number[] {
  const out = Array<number>(weeks).fill(0);
  for (const t of times) {
    const back = Math.floor((now.getTime() - t.getTime()) / (7 * 86_400_000));
    if (back >= 0 && back < weeks) out[weeks - 1 - back]++;
  }
  return out;
}

export async function getDashboard(db: DB, workspaceId: string, now = new Date(), tz = DEFAULT_TZ) {
  const [bl, history, followups, queue, failedStats, recent, week, review, replyTimes] = await Promise.all([
    db.select({ id: bloggers.id, status: bloggers.status }).from(bloggers).where(eq(bloggers.workspaceId, workspaceId)),
    db
      .select({ bloggerId: statusHistory.bloggerId, toStatus: statusHistory.toStatus })
      .from(statusHistory)
      .innerJoin(bloggers, eq(statusHistory.bloggerId, bloggers.id))
      .where(eq(bloggers.workspaceId, workspaceId)),
    db
      .select({ id: followupTasks.id, step: followupTasks.step, dueDate: followupTasks.dueDate, bloggerId: bloggers.id, name: bloggers.name, handle: bloggers.handle, platform: bloggers.platform, profileUrl: bloggers.profileUrl, email: bloggers.email, contactOther: bloggers.contactOther })
      .from(followupTasks)
      .innerJoin(bloggers, eq(followupTasks.bloggerId, bloggers.id))
      .where(and(eq(followupTasks.workspaceId, workspaceId), eq(followupTasks.state, "pending"), lte(followupTasks.dueDate, isoDay(now, tz))))
      .orderBy(followupTasks.dueDate),
    db
      .select({ status: messages.status, n: sql<number>`count(*)::int` })
      .from(messages)
      .where(and(eq(messages.workspaceId, workspaceId), inArray(messages.status, ["draft", "needs_review"])))
      .groupBy(messages.status),
    // bloggers whose most recent stats refresh failed
    db
      .selectDistinctOn([bloggerStats.bloggerId], {
        bloggerId: bloggerStats.bloggerId, name: bloggers.name, status: bloggerStats.status, error: bloggerStats.error,
      })
      .from(bloggerStats)
      .innerJoin(bloggers, eq(bloggerStats.bloggerId, bloggers.id))
      .where(eq(bloggers.workspaceId, workspaceId))
      .orderBy(bloggerStats.bloggerId, desc(bloggerStats.fetchedAt)),
    db
      .select({ at: statusHistory.at, toStatus: statusHistory.toStatus, actor: statusHistory.actor, bloggerId: bloggers.id, name: bloggers.name })
      .from(statusHistory)
      .innerJoin(bloggers, eq(statusHistory.bloggerId, bloggers.id))
      .where(and(eq(bloggers.workspaceId, workspaceId), gte(statusHistory.at, addDays(now, -14)), lte(statusHistory.at, now)))
      .orderBy(desc(statusHistory.at))
      .limit(8),
    weekStats(db, workspaceId, now),
    db
      .select({ id: messages.id, reasons: messages.reviewReasons, bloggerId: bloggers.id, name: bloggers.name, niche: bloggers.niche, platform: bloggers.platform, createdAt: messages.createdAt })
      .from(messages)
      .innerJoin(bloggers, eq(messages.bloggerId, bloggers.id))
      .where(and(eq(messages.workspaceId, workspaceId), eq(messages.status, "needs_review")))
      .orderBy(desc(messages.createdAt))
      .limit(3),
    // replies over the last 8 weeks, for the trend line on the headline card
    db
      .select({ at: statusHistory.at })
      .from(statusHistory)
      .innerJoin(bloggers, eq(statusHistory.bloggerId, bloggers.id))
      .where(and(eq(bloggers.workspaceId, workspaceId), eq(statusHistory.toStatus, "replied"), gte(statusHistory.at, addDays(now, -7 * WEEKS)), lte(statusHistory.at, now))),
  ]);

  const funnel = computeFunnel(bl, history);
  const reached = Object.fromEntries(funnel.stages.map((s) => [s.status, s.reached]));

  return {
    funnel,
    kpi: {
      total: funnel.total,
      contacted: reached.sent,
      replied: reached.replied,
      replyRate: reached.sent ? reached.replied / reached.sent : null,
      agreed: reached.agreed,
    },
    repliesByWeek: weeklyCounts(replyTimes.map((r) => r.at), now),
    published: reached.published ?? 0,
    followups,
    queue: {
      drafts: queue.find((q) => q.status === "draft")?.n ?? 0,
      needsReview: queue.find((q) => q.status === "needs_review")?.n ?? 0,
    },
    failedStats: failedStats.filter((r) => r.status === "failed"),
    recent,
    week,
    review,
  };
}
