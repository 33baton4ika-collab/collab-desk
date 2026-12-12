import { and, eq, gte, inArray, isNotNull } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggers, followupTasks, messages, statusHistory, workspaces } from "@/db/schema";
import { planFollowups, type FollowupInput } from "./rules";

/** Apply the follow-up rules to one workspace. Safe to run many times a day. */
export async function runFollowupsForWorkspace(db: DB, ws: typeof workspaces.$inferSelect, now = new Date()) {
  const bl = await db
    .select({ id: bloggers.id, status: bloggers.status })
    .from(bloggers)
    .where(and(eq(bloggers.workspaceId, ws.id), inArray(bloggers.status, ["sent", "opened"])));
  if (!bl.length) return { tasksCreated: 0, noResponse: 0 };
  const ids = bl.map((b) => b.id);
  const [sent, tasks] = await Promise.all([
    db
      .select({ bloggerId: messages.bloggerId, kind: messages.kind, sentAt: messages.sentAt })
      .from(messages)
      .where(and(inArray(messages.bloggerId, ids), eq(messages.status, "sent"), isNotNull(messages.sentAt))),
    db.select({ bloggerId: followupTasks.bloggerId, step: followupTasks.step }).from(followupTasks).where(inArray(followupTasks.bloggerId, ids)),
  ]);

  const rows: FollowupInput[] = bl.map((b) => ({
    bloggerId: b.id,
    status: b.status,
    sent: sent.filter((s) => s.bloggerId === b.id).map((s) => ({ kind: s.kind, sentAt: s.sentAt! })),
    taskSteps: tasks.filter((t) => t.bloggerId === b.id).map((t) => t.step),
  }));
  const plan = planFollowups(rows, ws.settings, now);

  await db.transaction(async (tx) => {
    if (plan.createTasks.length) {
      await tx
        .insert(followupTasks)
        .values(plan.createTasks.map((t) => ({ workspaceId: ws.id, bloggerId: t.bloggerId, step: t.step, dueDate: t.dueDate, createdAt: now })))
        .onConflictDoNothing(); // unique (blogger, step): a second run creates nothing
    }
    for (const id of plan.markNoResponse) {
      const updated = await tx
        .update(bloggers)
        .set({ status: "no_response", updatedAt: now })
        .where(and(eq(bloggers.id, id), inArray(bloggers.status, ["sent", "opened"])))
        .returning({ from: bloggers.status });
      if (updated.length) {
        const prev = bl.find((b) => b.id === id)!.status;
        await tx.insert(statusHistory).values({ bloggerId: id, fromStatus: prev, toStatus: "no_response", actor: "system", at: now });
      }
    }
  });
  return { tasksCreated: plan.createTasks.length, noResponse: plan.markNoResponse.length };
}

/** Daily cron: team workspaces and demo sandboxes opened in the last 3 days. */
export async function runFollowupsAll(db: DB, now = new Date()) {
  const active = await db
    .select()
    .from(workspaces)
    .where(and(inArray(workspaces.kind, ["team", "demo"]), gte(workspaces.lastSeenAt, new Date(now.getTime() - 3 * 86_400_000))));
  let tasksCreated = 0;
  let noResponse = 0;
  for (const ws of active) {
    const r = await runFollowupsForWorkspace(db, ws, now);
    tasksCreated += r.tasksCreated;
    noResponse += r.noResponse;
  }
  return { workspaces: active.length, tasksCreated, noResponse };
}
