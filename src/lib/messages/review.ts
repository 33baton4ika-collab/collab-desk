import { and, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggers, messageChecks, messages, statusHistory, type WorkspaceSettings } from "@/db/schema";
import { proposeFix } from "./autofix";
import { runRuleChecks } from "./checks";

type Result = { ok: true; count?: number } | { ok: false; error: string };
const REVIEWABLE = ["draft", "needs_review"] as const;

async function own(db: DB, workspaceId: string, id: string) {
  const [m] = await db.select().from(messages).where(and(eq(messages.id, id), eq(messages.workspaceId, workspaceId))).limit(1);
  return m ?? null;
}

/** A human approves one message. Allowed for flagged ones too: the person has read the reasons. */
export async function approveMessage(db: DB, workspaceId: string, id: string, now = new Date()): Promise<Result> {
  const m = await own(db, workspaceId, id);
  if (!m) return { ok: false, error: "Лист не знайдено" };
  if (m.status === "approved") return { ok: true };
  // "failed" can be approved again to retry sending
  if (!REVIEWABLE.includes(m.status as (typeof REVIEWABLE)[number]) && m.status !== "failed") {
    return { ok: false, error: "Цей лист уже не можна схвалити" };
  }
  await db.update(messages).set({ status: "approved", approvedAt: now }).where(eq(messages.id, id));
  return { ok: true };
}

/** "Approve everything that passed the checks": flagged messages are never included. */
export async function approveAllPassed(db: DB, workspaceId: string, now = new Date()): Promise<Result> {
  const rows = await db
    .update(messages)
    .set({ status: "approved", approvedAt: now })
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.status, "draft")))
    .returning({ id: messages.id });
  return { ok: true, count: rows.length };
}

export async function rejectMessage(db: DB, workspaceId: string, id: string, now = new Date()): Promise<Result> {
  const m = await own(db, workspaceId, id);
  if (!m) return { ok: false, error: "Лист не знайдено" };
  if (!REVIEWABLE.includes(m.status as (typeof REVIEWABLE)[number]) && m.status !== "approved") {
    return { ok: false, error: "Надісланий лист відхилити не можна" };
  }
  await db.transaction(async (tx) => {
    await tx.update(messages).set({ status: "rejected" }).where(eq(messages.id, id));
    // no other pending draft for this blogger → back to "new"
    const others = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.bloggerId, m.bloggerId), inArray(messages.status, ["draft", "needs_review", "approved"])));
    const [b] = await tx.select({ status: bloggers.status }).from(bloggers).where(eq(bloggers.id, m.bloggerId));
    if (!others.length && b?.status === "message_ready") {
      await tx.update(bloggers).set({ status: "new", updatedAt: now }).where(eq(bloggers.id, m.bloggerId));
      await tx.insert(statusHistory).values({ bloggerId: m.bloggerId, fromStatus: "message_ready", toStatus: "new", actor: "user", at: now });
    }
  });
  return { ok: true };
}

/** A human edits the text: rule checks run again; the AI fact-check is not repeated for human text. */
export async function editMessage(
  db: DB,
  ws: { id: string; settings: WorkspaceSettings },
  id: string,
  subject: string,
  body: string,
  now = new Date(),
): Promise<Result & { status?: "draft" | "needs_review" }> {
  const m = await own(db, ws.id, id);
  if (!m) return { ok: false, error: "Лист не знайдено" };
  if (!REVIEWABLE.includes(m.status as (typeof REVIEWABLE)[number])) return { ok: false, error: "Надісланий лист редагувати не можна" };
  if (!subject.trim() || !body.trim()) return { ok: false, error: "Тема і текст не можуть бути порожніми" };
  const [b] = await db.select().from(bloggers).where(eq(bloggers.id, m.bloggerId));
  const checks = runRuleChecks(subject, body, { blogger: b, settings: ws.settings, kind: m.kind });
  const failed = checks.filter((c) => !c.passed);
  const status = failed.length ? ("needs_review" as const) : ("draft" as const);
  await db.transaction(async (tx) => {
    await tx
      .update(messages)
      .set({ subject: subject.trim(), body: body.trim(), status, reviewReasons: failed.map((c) => ({ check: c.check, message: c.detail ?? "" })) })
      .where(eq(messages.id, id));
    await tx.insert(messageChecks).values(checks.map((c) => ({ messageId: id, check: c.check, passed: c.passed, detail: c.detail, raw: { editedByHuman: true }, at: now })));
  });
  return { ok: true, status };
}

/**
 * Approve the automatically corrected version of a flagged letter. The fix is computed again here,
 * from the stored letter, so what gets approved is exactly what the checks accept.
 */
export async function approveFixed(
  db: DB,
  ws: { id: string; settings: WorkspaceSettings },
  id: string,
  now = new Date(),
): Promise<Result> {
  const m = await own(db, ws.id, id);
  if (!m) return { ok: false, error: "Лист не знайдено" };
  if (m.status !== "needs_review") return { ok: false, error: "Цей лист уже не на перевірці" };
  const [b] = await db.select().from(bloggers).where(eq(bloggers.id, m.bloggerId));
  const ctx = { blogger: b, settings: ws.settings, kind: m.kind };
  const fix = proposeFix({ subject: m.subject, body: m.body, reasons: m.reviewReasons, aiPart: m.aiPart, ctx });
  if (!fix) return { ok: false, error: "Автоматично виправити цей лист не вийшло" };
  const checks = runRuleChecks(fix.subject, fix.body, ctx);
  await db.transaction(async (tx) => {
    await tx
      .update(messages)
      .set({ subject: fix.subject, body: fix.body, status: "approved", approvedAt: now, reviewReasons: [] })
      .where(eq(messages.id, id));
    await tx.insert(messageChecks).values(
      checks.map((c) => ({ messageId: id, check: c.check, passed: c.passed, detail: c.detail, raw: { autoFixed: fix.changes }, at: now })),
    );
  });
  return { ok: true };
}
