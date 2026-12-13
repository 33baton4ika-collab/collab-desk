import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggers, followupTasks, messages, statusHistory, type BloggerStatus } from "@/db/schema";
import { BEFORE_SEND, STATUS_LABEL, STOPS_FOLLOWUPS, WITHDRAWN_BY_STAGE, canChangeManually } from "./statuses";

export type ChangeResult = { ok: true } | { ok: false; error: string };

/** Manual status change from the UI or the Telegram bot. Validates ownership and the transition. */
export async function changeStatus(
  db: DB,
  workspaceId: string,
  bloggerId: string,
  to: BloggerStatus,
  actor: "user" | "bot" = "user",
): Promise<ChangeResult> {
  return db.transaction(async (tx) => {
    const [b] = await tx
      .select({ status: bloggers.status })
      .from(bloggers)
      .where(and(eq(bloggers.id, bloggerId), eq(bloggers.workspaceId, workspaceId)))
      .for("update")
      .limit(1);
    if (!b) return { ok: false, error: "Блогера не знайдено" };
    if (b.status === to) return { ok: true }; // double click: nothing to do
    if (!canChangeManually(b.status, to)) {
      return { ok: false, error: `Не можна змінити статус «${STATUS_LABEL[b.status]}» на «${STATUS_LABEL[to]}» вручну` };
    }

    await tx.update(bloggers).set({ status: to, updatedAt: new Date() }).where(eq(bloggers.id, bloggerId));
    await tx.insert(statusHistory).values({ bloggerId, fromStatus: b.status, toStatus: to, actor });
    if (STOPS_FOLLOWUPS.includes(to)) {
      await tx
        .update(followupTasks)
        .set({ state: "skipped" })
        .where(and(eq(followupTasks.bloggerId, bloggerId), inArray(followupTasks.state, ["pending", "drafted"])));
    }
    if (BEFORE_SEND.includes(b.status)) {
      // the unsent first letter is no longer needed: take it out of review so nobody sends it by mistake
      await tx
        .update(messages)
        .set({ status: "rejected", sendError: WITHDRAWN_BY_STAGE })
        .where(and(eq(messages.bloggerId, bloggerId), inArray(messages.status, ["draft", "needs_review", "approved", "failed"])));
    }
    return { ok: true };
  });
}

/**
 * Undo the last manual status change (a mis-click on "Integration published", say).
 * The history row is removed rather than countered, so the funnel stops counting the stage that never happened.
 * Only changes a person could have made by hand are undone; sending, opens and the cron are facts, not clicks.
 */
export async function undoLastStatus(db: DB, workspaceId: string, bloggerId: string): Promise<ChangeResult & { to?: BloggerStatus }> {
  return db.transaction(async (tx) => {
    const [b] = await tx
      .select({ status: bloggers.status })
      .from(bloggers)
      .where(and(eq(bloggers.id, bloggerId), eq(bloggers.workspaceId, workspaceId)))
      .for("update")
      .limit(1);
    if (!b) return { ok: false, error: "Блогера не знайдено" };
    const [last] = await tx
      .select({ id: statusHistory.id, from: statusHistory.fromStatus, to: statusHistory.toStatus })
      .from(statusHistory)
      .where(eq(statusHistory.bloggerId, bloggerId))
      .orderBy(desc(statusHistory.at), desc(statusHistory.id))
      .limit(1);
    if (!last || !last.from || last.to !== b.status || !canChangeManually(last.from, last.to)) {
      return { ok: false, error: "Останню зміну зробила система (відправка, відкриття листа), її не скасувати." };
    }
    await tx.delete(statusHistory).where(eq(statusHistory.id, last.id));
    await tx.update(bloggers).set({ status: last.from, updatedAt: new Date() }).where(eq(bloggers.id, bloggerId));
    if (STOPS_FOLLOWUPS.includes(last.to) && !STOPS_FOLLOWUPS.includes(last.from)) {
      await tx.update(followupTasks).set({ state: "pending" }).where(and(eq(followupTasks.bloggerId, bloggerId), eq(followupTasks.state, "skipped")));
    }
    if (BEFORE_SEND.includes(last.from)) {
      await tx
        .update(messages)
        .set({
          status: sql`case when jsonb_array_length(${messages.reviewReasons}) > 0 then 'needs_review'::message_status else 'draft'::message_status end`,
          sendError: null,
        })
        .where(and(eq(messages.bloggerId, bloggerId), eq(messages.status, "rejected"), eq(messages.sendError, WITHDRAWN_BY_STAGE)));
    }
    return { ok: true, to: last.from };
  });
}
