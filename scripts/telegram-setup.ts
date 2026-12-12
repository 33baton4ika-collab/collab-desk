/**
 * One-time bot setup: register the webhook (with a secret header) and the command menu.
 *   TELEGRAM_BOT_TOKEN=… TELEGRAM_WEBHOOK_SECRET=… APP_URL=https://… npm run telegram:setup
 */
import "dotenv/config";
import { BotApi, appUrl } from "../src/lib/telegram/client";

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!token || !secret) throw new Error("TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET are required");
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) throw new Error("TELEGRAM_WEBHOOK_SECRET may contain only A-Z a-z 0-9 _ -");
  const bot = new BotApi(token);
  const me = await bot.call<{ username: string }>("getMe", {});
  const url = `${appUrl()}/api/webhooks/telegram`;
  await bot.call("setWebhook", { url, secret_token: secret, allowed_updates: ["message"], drop_pending_updates: true });
  await bot.call("setMyCommands", {
    commands: [
      { command: "today", description: "Що зробити сьогодні" },
      { command: "stats", description: "Воронка за тиждень" },
      { command: "approve", description: "Черга схвалення" },
      { command: "help", description: "Що вміє бот" },
    ],
  });
  const info = await bot.call<{ url: string; pending_update_count: number; last_error_message?: string }>("getWebhookInfo", {});
  console.log(`Bot @${me.username}: webhook → ${info.url} (pending ${info.pending_update_count})${info.last_error_message ? `, last error: ${info.last_error_message}` : ""}`);
  console.log(`Set TELEGRAM_BOT_USERNAME=${me.username} in .env and on Vercel.`);
}

main().catch((e) => {
  console.error("Telegram setup failed:", e.message);
  process.exit(1);
});
