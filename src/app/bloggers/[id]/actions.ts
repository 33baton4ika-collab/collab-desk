"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { CONTACT_CHANNELS, bloggerStatus, bloggers, contactLog } from "@/db/schema";
import { requireWorkspace } from "@/lib/current-workspace";
import { changeStatus, undoLastStatus } from "@/lib/funnel/change-status";

export type StatusActionState = { error: string | null };

export async function changeStatusAction(_prev: StatusActionState, form: FormData): Promise<StatusActionState> {
  const bloggerId = String(form.get("bloggerId") ?? "");
  const to = String(form.get("to") ?? "");
  if (!(bloggerStatus.enumValues as readonly string[]).includes(to)) return { error: "Невідомий статус" };
  try {
    const { db, ws } = await requireWorkspace();
    const r = await changeStatus(db, ws.id, bloggerId, to as (typeof bloggerStatus.enumValues)[number]);
    if (!r.ok) return { error: r.error };
    if (to === "replied") {
      const { notifyReplied } = await import("@/lib/telegram/notify");
      const { appUrl, botFromEnv } = await import("@/lib/telegram/client");
      const [b] = await db.select({ id: bloggers.id, name: bloggers.name, handle: bloggers.handle }).from(bloggers).where(eq(bloggers.id, bloggerId));
      if (b) await notifyReplied(db, botFromEnv(), appUrl(), ws.id, b); // never throws
    }
    revalidatePath(`/bloggers/${bloggerId}`);
    revalidatePath("/");
    return { error: null };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[status] change failed", e);
    return { error: "Не вдалося змінити статус. Спробуйте ще раз." };
  }
}

export async function undoStatusAction(_prev: StatusActionState, form: FormData): Promise<StatusActionState> {
  const bloggerId = String(form.get("bloggerId") ?? "");
  try {
    const { db, ws } = await requireWorkspace();
    const r = await undoLastStatus(db, ws.id, bloggerId);
    if (!r.ok) return { error: r.error };
    revalidatePath(`/bloggers/${bloggerId}`);
    revalidatePath("/");
    return { error: null };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[status] undo failed", e);
    return { error: "Не вдалося скасувати. Спробуйте ще раз." };
  }
}

export type StatsActionState = { error: string | null; info: string | null };

export async function refreshStatsAction(_prev: StatsActionState, form: FormData): Promise<StatsActionState> {
  const { refreshBlogger } = await import("@/lib/stats/refresh");
  const bloggerId = String(form.get("bloggerId") ?? "");
  try {
    const { db, ws } = await requireWorkspace();
    const r = await refreshBlogger(db, ws, bloggerId, { youtubeKey: process.env.YOUTUBE_API_KEY });
    revalidatePath(`/bloggers/${bloggerId}`);
    revalidatePath("/");
    return r.ok ? { error: null, info: `Оновлено: ${r.stats.subscribers.toLocaleString("uk-UA")} підписників.` } : { error: r.error, info: null };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[stats] refresh failed", e);
    return { error: "Не вдалося оновити статистику. Спробуйте ще раз.", info: null };
  }
}

export async function manualStatsAction(_prev: StatsActionState, form: FormData): Promise<StatsActionState> {
  const { saveManualStats } = await import("@/lib/stats/refresh");
  const bloggerId = String(form.get("bloggerId") ?? "");
  const pick = (k: string) => {
    const v = String(form.get(k) ?? "").replace(/\s/g, "").replace(",", ".");
    return v === "" ? undefined : v;
  };
  try {
    const { db, ws } = await requireWorkspace();
    const r = await saveManualStats(db, ws, bloggerId, { subscribers: pick("subscribers"), avgViews: pick("avgViews"), postsPerWeek: pick("postsPerWeek") });
    if (!r.ok) return { error: r.error, info: null };
    revalidatePath(`/bloggers/${bloggerId}`);
    return { error: null, info: "Збережено." };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[stats] manual save failed", e);
    return { error: "Не вдалося зберегти. Спробуйте ще раз.", info: null };
  }
}

export type ContactState = { error: string | null; ok: number };

/** A line in the CRM log after a call, a DM or a meeting. */
export async function addContactAction(prev: ContactState, form: FormData): Promise<ContactState> {
  const bloggerId = String(form.get("bloggerId") ?? "");
  const channel = String(form.get("channel") ?? "");
  const summary = String(form.get("summary") ?? "").trim();
  const nextStep = String(form.get("nextStep") ?? "").trim();
  if (!(CONTACT_CHANNELS as readonly string[]).includes(channel)) return { ...prev, error: "Оберіть канал" };
  if (summary.length < 3) return { ...prev, error: "Напишіть, про що говорили" };
  if (summary.length > 1000 || nextStep.length > 300) return { ...prev, error: "Задовгий текст: до 1000 символів, наступний крок до 300" };
  try {
    const { db, ws } = await requireWorkspace();
    const [b] = await db.select({ id: bloggers.id }).from(bloggers).where(and(eq(bloggers.id, bloggerId), eq(bloggers.workspaceId, ws.id))).limit(1);
    if (!b) return { ...prev, error: "Блогера не знайдено" };
    await db.insert(contactLog).values({ bloggerId, channel: channel as (typeof CONTACT_CHANNELS)[number], summary, nextStep: nextStep || null });
    revalidatePath(`/bloggers/${bloggerId}`);
    return { error: null, ok: prev.ok + 1 };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[contact] add failed", e);
    return { ...prev, error: "Не вдалося зберегти. Спробуйте ще раз." };
  }
}

export type DealState = { error: string | null; ok: number };

/** Fee, payment, link and views of the integration. */
export async function saveDealAction(prev: DealState, form: FormData): Promise<DealState> {
  const bloggerId = String(form.get("bloggerId") ?? "");
  const get = (k: string) => String(form.get(k) ?? "").slice(0, 600);
  try {
    const { db, ws } = await requireWorkspace();
    const { saveDeal } = await import("@/lib/deals/deals");
    const r = await saveDeal(db, ws.id, bloggerId, {
      fee: get("fee"), payment: get("payment"), integrationUrl: get("integrationUrl"), views: get("views"), publishedOn: get("publishedOn"), note: get("note"),
      promoCode: get("promoCode"), orders: get("orders"), revenue: get("revenue"),
    });
    if (!r.ok) return { ...prev, error: r.error };
    revalidatePath(`/bloggers/${bloggerId}`);
    revalidatePath("/money");
    return { error: null, ok: prev.ok + 1 };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[deal] save failed", e);
    return { ...prev, error: "Не вдалося зберегти. Спробуйте ще раз." };
  }
}
