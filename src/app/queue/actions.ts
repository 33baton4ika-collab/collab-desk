"use server";

import { and, eq, isNotNull, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { bloggers, followupTasks } from "@/db/schema";
import { providerFromEnv } from "@/lib/ai";
import { requireWorkspace } from "@/lib/current-workspace";
import { generateDraft } from "@/lib/messages/generate";
import { approveAllPassed, approveFixed, approveMessage, editMessage, rejectMessage } from "@/lib/messages/review";
import { sendApproved, sendTestEmail } from "@/lib/email/send";
import { resendFromEnv } from "@/lib/email/sender";
import { isoDay } from "@/lib/time";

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
    const where = r.status === "draft" ? "Лист пройшов перевірки й чекає схвалення." : "Перевірки знайшли помилки: виправлення чекає схвалення в «Листах на перевірку».";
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
    return done([`Згенеровано ${targets.length}, з них із помилками: ${flagged}.`, ...notes].join(" "));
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

export async function approveFixedAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const r = await approveFixed(db, ws, String(form.get("messageId") ?? ""));
    if (!r.ok) return fail(r.error);
    refresh();
    return done("Виправлений лист схвалено.");
  });
}

/** A flagged letter that cannot be fixed automatically: write a new one instead. */
export async function rewriteAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const bloggerId = String(form.get("bloggerId") ?? "");
    const kindRaw = String(form.get("kind") ?? "initial");
    const kind = (["initial", "followup_1", "followup_2"] as const).find((k) => k === kindRaw) ?? "initial";
    const r = await generateDraft(db, ws, bloggerId, providerFromEnv(), { kind });
    if (!r.ok) return fail(r.error);
    refresh(bloggerId);
    return done(r.status === "draft" ? "Новий лист пройшов перевірки." : "Новий лист теж має зауваження: подивіться пропозицію виправлення.");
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

export async function sendApprovedAction(_prev: ActionState): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const r = await sendApproved(db, ws, { resend: resendFromEnv() });
    refresh();
    const parts: string[] = [];
    if (r.sent) parts.push(`Надіслано: ${r.sent}.`);
    if (r.simulated) parts.push(`Демо: ${r.simulated} лист(ів) «відправлено» без реальної пошти. Вигаданим блогерам нічого не надсилається.`);
    if (r.failed.length) parts.push(`Не вдалося: ${r.failed.map((f) => `${f.name} (${f.error})`).join("; ")}.`);
    if (r.skipped) parts.push(r.skipped);
    if (!parts.length) return fail("Немає схвалених листів.");
    return r.failed.length && !r.sent && !r.simulated ? fail(parts.join(" ")) : done(parts.join(" "));
  });
}

export async function testEmailAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const r = await sendTestEmail(db, ws, String(form.get("email") ?? ""), { resend: resendFromEnv() });
    return r.ok ? done("Лист надіслано. Перевірте пошту, зокрема папку «Спам».") : fail(r.error);
  });
}

/** Drafts for follow-ups that are due today (up to 5): they go through the same checks and approval. */
export async function generateFollowupsAction(_prev: ActionState): Promise<ActionState> {
  return guard(async () => {
    const { db, ws } = await requireWorkspace();
    const due = await db
      .select({ id: followupTasks.id, bloggerId: followupTasks.bloggerId, step: followupTasks.step })
      .from(followupTasks)
      .where(and(eq(followupTasks.workspaceId, ws.id), eq(followupTasks.state, "pending"), lte(followupTasks.dueDate, isoDay(new Date(), ws.settings.timezone))))
      .limit(5);
    if (!due.length) return fail("На сьогодні нагадувань немає.");
    const provider = providerFromEnv();
    const notes = new Set<string>();
    let made = 0;
    for (const t of due) {
      const r = await generateDraft(db, ws, t.bloggerId, provider, { kind: t.step === 1 ? "followup_1" : "followup_2" });
      if (!r.ok) {
        notes.add(r.error);
        continue;
      }
      if (r.note) notes.add(r.note);
      await db.update(followupTasks).set({ state: "drafted" }).where(eq(followupTasks.id, t.id));
      made++;
    }
    refresh();
    return done([`Підготовлено нагадувань: ${made}. Вони в розділі «Листи на перевірку».`, ...notes].join(" "));
  });
}

export type ChannelMessage = { id: string; subject: string; body: string; status: string; reasons: { check: string; message: string }[] };

/** Click on a channel: the pending letter for this blogger, or a newly written one. */
export async function channelDraftAction(bloggerId: string): Promise<{ ok: true; message: ChannelMessage; note: string | null } | { ok: false; error: string }> {
  try {
    const { draftForChannel } = await import("@/lib/messages/manual");
    const { db, ws } = await requireWorkspace();
    const r = await draftForChannel(db, ws, bloggerId, providerFromEnv());
    if (!r.ok) return r;
    if (r.generated) refresh(bloggerId);
    return { ok: true, message: r.message, note: r.note };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[channel] draft failed", e);
    return { ok: false, error: "Не вдалося підготувати текст. Спробуйте ще раз." };
  }
}

/** ✓ «Надіслала»: the person sent it in the channel themselves. */
export async function markSentAction(messageId: string, channel: "email" | "dm" | "other"): Promise<{ ok: boolean; error?: string }> {
  try {
    const { markSentManually } = await import("@/lib/messages/manual");
    const { db, ws } = await requireWorkspace();
    const r = await markSentManually(db, ws, messageId, channel);
    if (!r.ok) return { ok: false, error: r.error };
    refresh();
    return { ok: true };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[channel] mark sent failed", e);
    return { ok: false, error: "Не вдалося позначити. Спробуйте ще раз." };
  }
}

/** ✓ on a stage script (no template letter): the contact goes into the CRM log. */
export async function logWrittenAction(bloggerId: string, kind: "email" | "telegram" | "instagram" | "tiktok" | "youtube" | "link", purpose: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { and, eq } = await import("drizzle-orm");
    const { bloggers, contactLog } = await import("@/db/schema");
    const { db, ws } = await requireWorkspace();
    const [b] = await db.select({ id: bloggers.id }).from(bloggers).where(and(eq(bloggers.id, bloggerId), eq(bloggers.workspaceId, ws.id))).limit(1);
    if (!b) return { ok: false, error: "Блогера не знайдено" };
    await db.insert(contactLog).values({ bloggerId, channel: kind === "link" ? "other" : kind, summary: `Надіслано: ${purpose.slice(0, 200)}` });
    refresh(bloggerId);
    return { ok: true };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[channel] log written failed", e);
    return { ok: false, error: "Не вдалося записати. Спробуйте ще раз." };
  }
}
