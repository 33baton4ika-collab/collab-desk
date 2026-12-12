"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { eq } from "drizzle-orm";
import { bloggerStatus, bloggers } from "@/db/schema";
import { requireWorkspace } from "@/lib/current-workspace";
import { changeStatus } from "@/lib/funnel/change-status";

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
