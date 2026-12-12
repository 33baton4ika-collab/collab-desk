import { and, count, desc, eq, inArray, lte } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggerStats, bloggers, followupTasks, messages, workspaces } from "@/db/schema";
import { countWindow } from "@/lib/analytics/report";
import { DEFAULT_TZ, addDays, isoDay } from "@/lib/time";

export type Today = { followupsDue: number; drafts: number; needsReview: number; approved: number; statsFailed: number };

/** What needs a human today, for /today and the daily digest. */
export async function todaySummary(db: DB, workspaceId: string, now = new Date()): Promise<Today> {
  const [[tz]] = await Promise.all([db.select({ tz: workspaces.settings }).from(workspaces).where(eq(workspaces.id, workspaceId))]);
  const today = isoDay(now, tz?.tz.timezone ?? DEFAULT_TZ);
  const [[due], byStatus, latestStats] = await Promise.all([
    db.select({ n: count() }).from(followupTasks).where(and(eq(followupTasks.workspaceId, workspaceId), eq(followupTasks.state, "pending"), lte(followupTasks.dueDate, today))),
    db.select({ status: messages.status, n: count() }).from(messages).where(and(eq(messages.workspaceId, workspaceId), inArray(messages.status, ["draft", "needs_review", "approved"]))).groupBy(messages.status),
    db
      .selectDistinctOn([bloggerStats.bloggerId], { status: bloggerStats.status })
      .from(bloggerStats)
      .innerJoin(bloggers, eq(bloggerStats.bloggerId, bloggers.id))
      .where(eq(bloggers.workspaceId, workspaceId))
      .orderBy(bloggerStats.bloggerId, desc(bloggerStats.fetchedAt)),
  ]);
  const n = (s: string) => byStatus.find((x) => x.status === s)?.n ?? 0;
  return {
    followupsDue: due.n,
    drafts: n("draft"),
    needsReview: n("needs_review"),
    approved: n("approved"),
    statsFailed: latestStats.filter((x) => x.status === "failed").length,
  };
}

export async function weekStats(db: DB, workspaceId: string, now = new Date()) {
  const start = addDays(now, -7);
  const [cur, prev] = await Promise.all([countWindow(db, workspaceId, start, now), countWindow(db, workspaceId, addDays(start, -7), start)]);
  return { cur, prev };
}
