import { randomBytes } from "node:crypto";
import { and, eq, isNotNull, ne } from "drizzle-orm";
import type { DB } from "@/db/client";
import { telegramLinks } from "@/db/schema";
import { esc, type InlineButton, type OutgoingMessage } from "./client";
import { todaySummary, weekStats } from "./summary";

export type TgUpdate = { update_id?: number; message?: { chat?: { id?: number | string; type?: string }; text?: string } };

const HELP =
  "Я бот Collab Desk.\n\n" +
  "/today — що зробити сьогодні\n" +
  "/stats — воронка за тиждень\n" +
  "/approve — посилання на листи, що чекають перевірки\n\n" +
  "Також я пишу сам: коли блогер відповів і щоранку, якщо є що схвалити.";

export function newLinkToken(): string {
  return randomBytes(18).toString("base64url"); // 24 chars, fits Telegram's 64-char /start payload
}

/** "Open in Collab Desk": a link that opens THIS workspace (the token is a secret only this chat has). */
export function openUrl(appUrl: string, token: string, to: "/queue" | "/" | "/analytics" | `/bloggers/${string}` = "/") {
  return `${appUrl}/open/${token}?to=${encodeURIComponent(to)}`;
}

async function linkForChat(db: DB, chatId: string) {
  const [l] = await db.select().from(telegramLinks).where(eq(telegramLinks.chatId, chatId)).limit(1);
  return l ?? null;
}

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

export function formatToday(t: Awaited<ReturnType<typeof todaySummary>>): string {
  const lines: string[] = [];
  if (t.followupsDue) lines.push(`• ${t.followupsDue} ${plural(t.followupsDue, "нагадування", "нагадування", "нагадувань")} пора підготувати`);
  if (t.drafts) lines.push(`• ${t.drafts} ${plural(t.drafts, "лист чекає", "листи чекають", "листів чекають")} схвалення`);
  if (t.needsReview) lines.push(`• ${t.needsReview} на ручній перевірці (перевірки знайшли проблеми)`);
  if (t.approved) lines.push(`• ${t.approved} ${plural(t.approved, "схвалений лист чекає", "схвалені листи чекають", "схвалених листів чекають")} відправки`);
  if (t.statsFailed) lines.push(`• статистика ${t.statsFailed} ${plural(t.statsFailed, "блогера", "блогерів", "блогерів")} не оновилась`);
  return lines.length ? `<b>Сьогодні</b>\n${lines.join("\n")}` : "<b>Сьогодні</b>\nНічого термінового. 🎉";
}

/**
 * Handle one webhook update and return the replies to send.
 * Pure with respect to Telegram: the route sends what this returns, so tests need no network.
 */
export async function handleUpdate(db: DB, update: TgUpdate, ctx: { appUrl: string; now?: Date }): Promise<OutgoingMessage[]> {
  const chatId = update.message?.chat?.id;
  const text = update.message?.text?.trim();
  if (chatId === undefined || !text) return []; // stickers, joins, edits: nothing to say
  const chat = String(chatId);
  const reply = (t: string, buttons?: InlineButton[]): OutgoingMessage[] => [{ chatId: chat, text: t, buttons }];
  const [cmdRaw, ...args] = text.split(/\s+/);
  const cmd = cmdRaw.toLowerCase().replace(/@\w+$/, ""); // "/today@CollabDeskBot" in groups

  if (cmd === "/start") {
    const token = args[0];
    if (!token) return reply(`${HELP}\n\nЩоб підключити чат, відкрийте Collab Desk → «Налаштування» → «Підключити Telegram».`);
    const [link] = await db.select().from(telegramLinks).where(eq(telegramLinks.linkToken, token)).limit(1);
    // single use: a link already bound to another chat cannot be taken over by whoever sees it
    if (!link || (link.chatId && link.chatId !== chat)) {
      return reply("Це посилання недійсне або вже використане. Створіть нове в Collab Desk → «Налаштування».");
    }
    await db.transaction(async (tx) => {
      // one chat follows one workspace: the newest connection wins
      await tx.delete(telegramLinks).where(and(eq(telegramLinks.chatId, chat), ne(telegramLinks.id, link.id)));
      await tx.update(telegramLinks).set({ chatId: chat }).where(eq(telegramLinks.id, link.id));
    });
    return reply(`Готово, чат підключено до Collab Desk ✅\n\n${HELP}`, [{ text: "Відкрити Collab Desk", url: openUrl(ctx.appUrl, token) }]);
  }

  const link = await linkForChat(db, chat);
  if (!link) return reply("Цей чат ще не підключено. Відкрийте Collab Desk → «Налаштування» → «Підключити Telegram».");

  switch (cmd) {
    case "/today": {
      const t = await todaySummary(db, link.workspaceId, ctx.now);
      return reply(formatToday(t), [{ text: "Відкрити листи на перевірку", url: openUrl(ctx.appUrl, link.linkToken, "/queue") }]);
    }
    case "/stats": {
      const { cur, prev } = await weekStats(db, link.workspaceId, ctx.now);
      const d = (a: number, b: number) => (a === b ? "" : ` (${a > b ? "+" : "−"}${Math.abs(a - b)})`);
      return reply(
        "<b>Воронка за 7 днів</b> (у дужках — зміна до попереднього тижня)\n" +
          `Надіслано: ${cur.sent}${d(cur.sent, prev.sent)}\n` +
          `Відповіли: ${cur.replied}${d(cur.replied, prev.replied)}\n` +
          `Домовились: ${cur.agreed}${d(cur.agreed, prev.agreed)}\n` +
          `Вийшло інтеграцій: ${cur.published}${d(cur.published, prev.published)}`,
        [{ text: "Аналітика «хто відповідає»", url: openUrl(ctx.appUrl, link.linkToken, "/analytics") }],
      );
    }
    case "/approve": {
      const t = await todaySummary(db, link.workspaceId, ctx.now);
      const waiting = t.drafts + t.needsReview;
      return reply(
        waiting ? `На схвалення: ${t.drafts} пройшли перевірку, ${t.needsReview} з зауваженнями.` : "Зараз нічого не чекає схвалення.",
        [{ text: "Відкрити листи на перевірку", url: openUrl(ctx.appUrl, link.linkToken, "/queue") }],
      );
    }
    case "/help":
      return reply(HELP);
    default:
      return reply(`Не знаю команду «${esc(cmdRaw.slice(0, 40))}».\n\n${HELP}`);
  }
}

/** Chats connected to a workspace. */
export async function linkedChats(db: DB, workspaceId: string) {
  return db.select().from(telegramLinks).where(and(eq(telegramLinks.workspaceId, workspaceId), isNotNull(telegramLinks.chatId)));
}
