"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { telegramLinks } from "@/db/schema";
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
