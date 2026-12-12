import { and, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggers, followupTasks, statusHistory, type BloggerStatus } from "@/db/schema";
import { STATUS_LABEL, STOPS_FOLLOWUPS, canChangeManually } from "./statuses";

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
    return { ok: true };
  });
}
