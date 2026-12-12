import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggerStats, bloggers, messages, statusHistory, type BloggerStatus, type Platform } from "@/db/schema";
import { sizeBucket, type SizeBucket } from "@/lib/demo/content";

/** One outreach = one blogger's first message, with everything we may learn from. */
export type OutreachRow = {
  bloggerId: string;
  niche: string;
  platform: Platform;
  size: SizeBucket | "unknown";
  variant: "A" | "B";
  weekday: number; // 0 = Monday
  hour: number;
  replied: boolean;
  sentAt: Date;
};

/** Statuses that mean "they answered" (agreed/declined come after a reply). */
const ANSWERED: BloggerStatus[] = ["replied", "agreed", "published", "declined"];

/** Latest successful subscriber count per blogger → size bucket. */
export async function sizeByBlogger(db: DB, ids: string[]): Promise<Map<string, SizeBucket>> {
  if (!ids.length) return new Map();
  const rows = await db
    .selectDistinctOn([bloggerStats.bloggerId], { bloggerId: bloggerStats.bloggerId, subscribers: bloggerStats.subscribers })
    .from(bloggerStats)
    .where(and(inArray(bloggerStats.bloggerId, ids), eq(bloggerStats.status, "ok"), isNotNull(bloggerStats.subscribers)))
    .orderBy(bloggerStats.bloggerId, desc(bloggerStats.fetchedAt));
  return new Map(rows.map((r) => [r.bloggerId, sizeBucket(r.subscribers!)]));
}

export async function loadOutreach(db: DB, workspaceId: string): Promise<OutreachRow[]> {
  const sent = await db
    .select({
      bloggerId: messages.bloggerId, variant: messages.variant, weekday: messages.sendWeekday, hour: messages.sendHour, sentAt: messages.sentAt,
      niche: bloggers.niche, platform: bloggers.platform,
    })
    .from(messages)
    .innerJoin(bloggers, eq(messages.bloggerId, bloggers.id))
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.kind, "initial"), eq(messages.status, "sent"), isNotNull(messages.sentAt)));
  if (!sent.length) return [];
  const ids = sent.map((s) => s.bloggerId);
  const [answered, sizes] = await Promise.all([
    db.selectDistinct({ bloggerId: statusHistory.bloggerId }).from(statusHistory).where(and(inArray(statusHistory.bloggerId, ids), inArray(statusHistory.toStatus, ANSWERED))),
    sizeByBlogger(db, ids),
  ]);
  const answeredSet = new Set(answered.map((a) => a.bloggerId));
  return sent.map((s) => ({
    bloggerId: s.bloggerId,
    niche: s.niche ?? "не вказано",
    platform: s.platform,
    size: sizes.get(s.bloggerId) ?? "unknown",
    variant: s.variant,
    weekday: s.weekday ?? 0,
    hour: s.hour ?? 12,
    replied: answeredSet.has(s.bloggerId),
    sentAt: s.sentAt!,
  }));
}
