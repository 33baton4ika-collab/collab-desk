"use server";

import { and, eq, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { bloggers } from "@/db/schema";
import { providerFromEnv } from "@/lib/ai";
import { requireWorkspace } from "@/lib/current-workspace";
import { generateDraft } from "@/lib/messages/generate";
import { approveAllPassed, approveMessage, editMessage, rejectMessage } from "@/lib/messages/review";

export type ActionState = { error: string | null; info: string | null };
const done = (info: string | null = null): ActionState => ({ error: null, info });
const fail = (error: string): ActionState => ({ error, info: null });

function refresh(bloggerId?: string) {
  revalidatePath("/queue");
  revalidatePath("/");
  if (bloggerId) revalidatePath(`/bloggers/${bloggerId}`);
}

async function guard(fn: () => Promise<ActionState>): Promise<ActionState> {
  try {
    return await fn();
  } catch (e) {
    unstable_rethrow(e);
    console.error("[queue action] failed", e);
    return fail("Щось пішло не так. Дані не змінено, спробуйте ще раз.");
  }
}

export async function generateAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const bloggerId = String(form.get("bloggerId") ?? "");
    const r = await generateDraft(db, ws, bloggerId, providerFromEnv());
    if (!r.ok) return fail(r.error);
    refresh(bloggerId);
    const where = r.status === "draft" ? "Лист пройшов перевірки й чекає схвалення." : "Перевірки знайшли проблеми: лист у черзі на ручну перевірку.";
    return done([where, r.note].filter(Boolean).join(" "));
  });
}

/** Drafts for up to 5 "new" bloggers at once: enough to see the queue fill, small enough for the free AI quota. */
export async function generateBatchAction(_prev: ActionState): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const targets = await db
      .select({ id: bloggers.id })
      .from(bloggers)
      .where(and(eq(bloggers.workspaceId, ws.id), eq(bloggers.status, "new"), isNotNull(bloggers.email)))
      .limit(5);
    if (!targets.length) return fail("Немає нових блогерів з email.");
    const provider = providerFromEnv();
    const notes = new Set<string>();
    let flagged = 0;
    for (const t of targets) {
      const r = await generateDraft(db, ws, t.id, provider);
      if (r.ok && r.status === "needs_review") flagged++;
      if (r.ok && r.note) notes.add(r.note);
    }
    refresh();
    return done([`Згенеровано ${targets.length}, з них на ручну перевірку: ${flagged}.`, ...notes].join(" "));
  });
}

export async function approveAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const r = await approveMessage(db, ws.id, String(form.get("messageId") ?? ""));
    if (!r.ok) return fail(r.error);
    refresh();
    return done("Схвалено.");
  });
}

export async function approveAllAction(_prev: ActionState): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const r = await approveAllPassed(db, ws.id);
    if (!r.ok) return fail(r.error);
    refresh();
    return done(r.count ? `Схвалено листів: ${r.count}. Листи з зауваженнями не чіпали.` : "Немає листів, що пройшли перевірку.");
  });
}

export async function rejectAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const r = await rejectMessage(db, ws.id, String(form.get("messageId") ?? ""));
    if (!r.ok) return fail(r.error);
    refresh();
    return done("Відхилено.");
  });
}

export async function editAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const subject = String(form.get("subject") ?? "").slice(0, 300);
    const body = String(form.get("body") ?? "").slice(0, 5000);
    const r = await editMessage(db, ws, String(form.get("messageId") ?? ""), subject, body);
    if (!r.ok) return fail(r.error);
    refresh();
    return done(r.status === "draft" ? "Збережено: усі перевірки пройдено." : "Збережено, але перевірки ще знаходять проблеми.");
  });
}
