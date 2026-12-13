import { eq, isNotNull } from "drizzle-orm";
import type { DB } from "@/db/client";
import { telegramLinks } from "@/db/schema";
import { linkedChats, formatToday, openUrl } from "./bot";
import { TelegramError, esc, type InlineButton, type TelegramClient } from "./client";
import { todaySummary } from "./summary";

/**
 * Send to every chat connected to a workspace. Never throws: a notification must not break
 * the action that caused it. Chats that blocked the bot are disconnected.
 */
export async function notifyWorkspace(
  db: DB,
  client: TelegramClient | null,
  workspaceId: string,
  build: (token: string) => { text: string; buttons?: InlineButton[] },
): Promise<number> {
  if (!client) return 0;
  let sent = 0;
  try {
    for (const l of await linkedChats(db, workspaceId)) {
      const m = build(l.linkToken);
      try {
        await client.send({ chatId: l.chatId!, ...m });
        sent++;
      } catch (e) {
        if (e instanceof TelegramError && e.kind === "blocked") await db.delete(telegramLinks).where(eq(telegramLinks.id, l.id));
        else console.error("[telegram] notify failed", e);
      }
    }
  } catch (e) {
    console.error("[telegram] notify failed", e);
  }
  return sent;
}

export function notifyReplied(db: DB, client: TelegramClient | null, appUrl: string, ws: string, b: { id: string; name: string; handle: string }) {
  return notifyWorkspace(db, client, ws, (token) => ({
    text: `↩ <b>${esc(b.name)}</b> (@${esc(b.handle)}) відповів(ла) на лист. Нагадування для цього блогера скасовано.`,
    buttons: [{ text: "Відкрити картку", url: openUrl(appUrl, token, `/bloggers/${b.id}`) }],
  }));
}

/** Morning digest for every connected workspace that has something to do. */
export async function sendDailyDigests(db: DB, client: TelegramClient | null, appUrl: string, now = new Date()) {
  if (!client) return { workspaces: 0, sent: 0 };
  const rows = await db.selectDistinct({ ws: telegramLinks.workspaceId }).from(telegramLinks).where(isNotNull(telegramLinks.chatId));
  let sent = 0;
  for (const { ws } of rows) {
    const t = await todaySummary(db, ws, now);
    if (!t.followupsDue && !t.drafts && !t.needsReview && !t.statsFailed) continue;
    sent += await notifyWorkspace(db, client, ws, (token) => ({
      text: formatToday(t),
      buttons: [{ text: "Відкрити листи на перевірку", url: openUrl(appUrl, token, "/queue") }],
    }));
  }
  return { workspaces: rows.length, sent };
}

