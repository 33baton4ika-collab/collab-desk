"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { telegramLinks, workspaces } from "@/db/schema";
import { requireWorkspace } from "@/lib/current-workspace";
import { newLinkToken } from "@/lib/telegram/bot";

export type ConnectState = { url: string | null; error: string | null };

export async function connectTelegramAction(_prev: ConnectState): Promise<ConnectState> {
  const bot = process.env.TELEGRAM_BOT_USERNAME;
  if (!bot || !process.env.TELEGRAM_BOT_TOKEN) return { url: null, error: "Бота ще не налаштовано на цьому сайті." };
  try {
    const { db, ws } = await requireWorkspace();
    const token = newLinkToken();
    await db.insert(telegramLinks).values({ workspaceId: ws.id, linkToken: token });
    return { url: `https://t.me/${bot.replace(/^@/, "")}?start=${token}`, error: null };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[settings] telegram link failed", e);
    return { url: null, error: "Не вдалося створити посилання. Спробуйте ще раз." };
  }
}

export async function disconnectTelegramAction(): Promise<void> {
  const { db, ws } = await requireWorkspace();
  await db.delete(telegramLinks).where(eq(telegramLinks.workspaceId, ws.id));
  revalidatePath("/settings");
}

export type EconomyState = { error: string | null; ok: number };

/** Hourly rate and monthly volume: the two numbers the savings estimate depends on. */
export async function saveEconomyAction(prev: EconomyState, form: FormData): Promise<EconomyState> {
  const n = (k: string) => Number(String(form.get(k) ?? "").replace(/[\s\u00a0₴]|грн/gi, "").replace(",", "."));
  const hourlyRate = Math.round(n("hourlyRate"));
  const bloggersPerMonth = Math.round(n("bloggersPerMonth"));
  if (!Number.isFinite(hourlyRate) || hourlyRate < 1 || hourlyRate > 100_000) return { ...prev, error: "Вартість години: число від 1 до 100 000 грн" };
  if (!Number.isFinite(bloggersPerMonth) || bloggersPerMonth < 1 || bloggersPerMonth > 100_000) return { ...prev, error: "Блогерів на місяць: число від 1 до 100 000" };
  try {
    const { db, ws } = await requireWorkspace();
    await db.update(workspaces).set({ settings: { ...ws.settings, hourlyRate, bloggersPerMonth } }).where(eq(workspaces.id, ws.id));
    revalidatePath("/", "layout");
    return { error: null, ok: prev.ok + 1 };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[settings] economy save failed", e);
    return { ...prev, error: "Не вдалося зберегти. Спробуйте ще раз." };
  }
}
