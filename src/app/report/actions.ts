"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getAnalytics } from "@/lib/analytics";
import { buildWeeklyReport, saveReport } from "@/lib/analytics/report";
import { requireWorkspace } from "@/lib/current-workspace";

export async function buildReportAction(_prev: { error: string | null }): Promise<{ error: string | null }> {
  try {
    const { db, ws } = await requireWorkspace();
    const a = await getAnalytics(db, ws.id, ws.settings);
    await saveReport(db, ws.id, await buildWeeklyReport(db, ws.id, a, new Date(), ws.settings.timezone));
    revalidatePath("/report");
    return { error: null };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[report] failed", e);
    return { error: "Не вдалося зібрати звіт. Спробуйте ще раз." };
  }
}
