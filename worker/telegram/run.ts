/**
 * Weekly Telegram stats worker (GitHub Actions, see .github/workflows/telegram-stats.yml).
 * Opens https://t.me/s/<channel> in headless Chromium, no login, with pauses and retries,
 * and writes results to the same database the app uses.
 */
import "dotenv/config";
import { chromium } from "playwright";
import { openDb } from "../../src/db/client";
import { runJob } from "../../src/lib/jobs";
import { runTelegramWorker, type PageLoader } from "./core";

async function main() {
  if (!process.env.DATABASE_URL?.startsWith("postgres")) {
    console.error("DATABASE_URL must point to the production Postgres");
    process.exit(1);
  }
  const db = await openDb();
  const browser = await chromium.launch();
  const context = await browser.newContext({ locale: "en-US", userAgent: "Mozilla/5.0 (compatible; CollabDeskStats/1.0; +https://github.com/33baton4ika-collab/collab-desk)" });
  const page = await context.newPage();
  const load: PageLoader = async (url) => {
    const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    return { html: await page.content(), finalUrl: page.url(), status: res?.status() ?? null };
  };
  try {
    const result = await runJob(db, "telegram_stats", () => runTelegramWorker(db, load));
    console.log(JSON.stringify(result));
    process.exitCode = result.ok ? 0 : 1;
  } finally {
    await browser.close();
  }
  process.exit();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
