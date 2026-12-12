import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DB } from "@/db/client";
import { telegramLinks, workspaces } from "@/db/schema";
import { formatToday, handleUpdate, linkedChats, newLinkToken, openUrl } from "@/lib/telegram/bot";
import { BotApi, TelegramError, esc, type OutgoingMessage, type TelegramClient } from "@/lib/telegram/client";
import { notifyReplied, sendDailyDigests } from "@/lib/telegram/notify";
import { createDemoSandbox } from "@/lib/workspace";
import { createTestDb } from "../helpers/db";

const APP = "https://app.test";
const NOW = new Date("2026-12-12T10:00:00Z");
const msg = (chat: number, text: string) => ({ update_id: 1, message: { chat: { id: chat, type: "private" }, text } });

class FakeTg implements TelegramClient {
  sent: OutgoingMessage[] = [];
  constructor(private blocked = new Set<string>()) {}
  async send(m: OutgoingMessage) {
    if (this.blocked.has(m.chatId)) throw new TelegramError("Forbidden: bot was blocked by the user", "blocked");
    this.sent.push(m);
  }
}

let db: DB;
let ws: string;
let token: string;

beforeEach(async () => {
  db = await createTestDb();
  const r = await createDemoSandbox(db, { now: NOW });
  if (!r.ok) throw new Error();
  ws = r.id;
  token = newLinkToken();
  await db.insert(telegramLinks).values({ workspaceId: ws, linkToken: token });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("linking a chat", () => {
  it("/start <token> connects the chat and gives an 'open' link with the same secret", async () => {
    const [r] = await handleUpdate(db, msg(42, `/start ${token}`), { appUrl: APP, now: NOW });
    expect(r.text).toContain("чат підключено");
    expect(r.buttons?.[0].url).toBe(`${APP}/open/${token}?to=%2F`);
    expect((await linkedChats(db, ws)).map((l) => l.chatId)).toEqual(["42"]);
  });

  it("the link is single-use: another chat cannot take it over", async () => {
    await handleUpdate(db, msg(42, `/start ${token}`), { appUrl: APP });
    const [r] = await handleUpdate(db, msg(99, `/start ${token}`), { appUrl: APP });
    expect(r.text).toContain("недійсне або вже використане");
    expect((await linkedChats(db, ws)).map((l) => l.chatId)).toEqual(["42"]);
  });

  it("a chat follows only one workspace: reconnecting moves it", async () => {
    await handleUpdate(db, msg(42, `/start ${token}`), { appUrl: APP });
    const [other] = await db.insert(workspaces).values({ kind: "demo", name: "o" }).returning();
    const t2 = newLinkToken();
    await db.insert(telegramLinks).values({ workspaceId: other.id, linkToken: t2 });
    await handleUpdate(db, msg(42, `/start ${t2}`), { appUrl: APP });
    expect(await db.select().from(telegramLinks).where(eq(telegramLinks.chatId, "42"))).toHaveLength(1);
    expect(await linkedChats(db, ws)).toHaveLength(0);
  });

  it("unknown chats are told how to connect instead of being ignored", async () => {
    const [r] = await handleUpdate(db, msg(7, "/today"), { appUrl: APP });
    expect(r.text).toContain("ще не підключено");
  });
});

describe("commands", () => {
  beforeEach(async () => {
    await handleUpdate(db, msg(42, `/start ${token}`), { appUrl: APP });
  });

  it("/today lists what needs a human today, with a button to the queue", async () => {
    const [r] = await handleUpdate(db, msg(42, "/today"), { appUrl: APP, now: NOW });
    expect(r.text).toMatch(/нагадуван/);
    expect(r.text).toContain("10 листів чекають схвалення");
    expect(r.text).toContain("8 на ручній перевірці");
    expect(r.text).toContain("статистика 3 блогерів не оновилась");
    expect(r.buttons?.[0].url).toBe(openUrl(APP, token, "/queue"));
  });

  it("/stats shows the week's funnel with changes; /approve counts the queue; works with @BotName suffix", async () => {
    const [s] = await handleUpdate(db, msg(42, "/stats@CollabDeskBot"), { appUrl: APP, now: NOW });
    expect(s.text).toContain("Воронка за 7 днів");
    expect(s.text).toMatch(/Надіслано: \d+/);
    const [a] = await handleUpdate(db, msg(42, "/approve"), { appUrl: APP, now: NOW });
    expect(a.text).toBe("На схвалення: 10 пройшли перевірку, 8 з зауваженнями.");
  });

  it("an unknown command gets help, and user text is escaped", async () => {
    const [r] = await handleUpdate(db, msg(42, "/<b>hack</b>"), { appUrl: APP });
    expect(r.text).toContain("Не знаю команду «/&lt;b&gt;hack&lt;/b&gt;»");
    expect(r.text).toContain("/today");
  });

  it("ignores updates without text (stickers, joins)", async () => {
    expect(await handleUpdate(db, { update_id: 1, message: { chat: { id: 42 } } }, { appUrl: APP })).toEqual([]);
  });
});

describe("notifications", () => {
  it("'blogger replied' goes to connected chats; a chat that blocked the bot is disconnected; never throws", async () => {
    await handleUpdate(db, msg(42, `/start ${token}`), { appUrl: APP });
    const t2 = newLinkToken();
    await db.insert(telegramLinks).values({ workspaceId: ws, linkToken: t2 });
    await handleUpdate(db, msg(13, `/start ${t2}`), { appUrl: APP });
    const tg = new FakeTg(new Set(["13"]));
    const n = await notifyReplied(db, tg, APP, ws, { id: "11111111-1111-4111-8111-111111111111", name: "Олена <Тест>", handle: "olena" });
    expect(n).toBe(1);
    expect(tg.sent[0].text).toContain("Олена &lt;Тест&gt;");
    expect((await linkedChats(db, ws)).map((l) => l.chatId)).toEqual(["42"]);
    expect(await notifyReplied(db, null, APP, ws, { id: "x", name: "x", handle: "x" })).toBe(0); // bot not configured
  });

  it("the daily digest is sent only where there is something to do", async () => {
    await handleUpdate(db, msg(42, `/start ${token}`), { appUrl: APP });
    const tg = new FakeTg();
    expect(await sendDailyDigests(db, tg, APP, NOW)).toEqual({ workspaces: 1, sent: 1 });
    expect(tg.sent[0].text).toContain("<b>Сьогодні</b>");
  });

  it("formats an empty day", () => {
    expect(formatToday({ followupsDue: 0, drafts: 0, needsReview: 0, approved: 0, statsFailed: 0 })).toContain("Нічого термінового");
  });
});

describe("Bot API client", () => {
  it("sends HTML with an inline button and maps errors", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ ok: true, result: {} })));
    await new BotApi("T", f).send({ chatId: "1", text: "hi", buttons: [{ text: "Open", url: "https://x" }] });
    const body = JSON.parse(String(f.mock.calls[0][1]!.body));
    expect(f.mock.calls[0][0]).toBe("https://api.telegram.org/botT/sendMessage");
    expect(body).toMatchObject({ chat_id: "1", parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "Open", url: "https://x" }]] } });
    const blocked = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ ok: false, description: "Forbidden" }), { status: 403 }));
    await expect(new BotApi("T", blocked).send({ chatId: "1", text: "x" })).rejects.toMatchObject({ kind: "blocked" });
  });
  it("escapes HTML", () => expect(esc("a<b>&c")).toBe("a&lt;b&gt;&amp;c"));
});
