"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { bloggerStatus } from "@/db/schema";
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
    revalidatePath(`/bloggers/${bloggerId}`);
    revalidatePath("/");
    return { error: null };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[status] change failed", e);
    return { error: "Не вдалося змінити статус. Спробуйте ще раз." };
  }
}
