import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { handleUpdate, type TgUpdate } from "@/lib/telegram/bot";
import { appUrl, botFromEnv } from "@/lib/telegram/client";

function secretOk(got: string | null, expected: string | undefined) {
  if (!expected || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Telegram bot webhook. Telegram sends the secret set via setWebhook in a header.
 * Always answers 200 for authentic updates (otherwise Telegram retries the same update),
 * and always replies something to the user, even on an internal error.
 */
export async function POST(req: NextRequest) {
  if (!secretOk(req.headers.get("x-telegram-bot-api-secret-token"), process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const bot = botFromEnv();
  if (!bot) return NextResponse.json({ error: "bot not configured" }, { status: 503 });

  let update: TgUpdate;
  try {
    update = (await req.json()) as TgUpdate;
  } catch {
    return NextResponse.json({ ok: true }); // malformed: nothing to answer, do not make Telegram retry
  }
  const chatId = update.message?.chat?.id;
  try {
    const replies = await handleUpdate(await getDb(), update, { appUrl: appUrl() });
    for (const r of replies) await bot.send(r);
  } catch (e) {
    console.error("[telegram] update failed", e);
    if (chatId !== undefined) {
      await bot.send({ chatId: String(chatId), text: "Щось пішло не так на нашому боці. Спробуйте ще раз за хвилину." }).catch(() => {});
    }
  }
  return NextResponse.json({ ok: true });
}
