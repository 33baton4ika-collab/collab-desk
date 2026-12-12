import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";

/** Which integrations are configured (booleans only, never values) and whether the database answers. */
export async function GET() {
  let database = false;
  try {
    await (await getDb()).execute(sql`select 1`);
    database = true;
  } catch (e) {
    console.error("[health] db", e);
  }
  const has = (k: string) => !!process.env[k];
  return NextResponse.json(
    {
      database,
      ai: has("GEMINI_API_KEY"),
      email: has("RESEND_API_KEY"),
      emailWebhook: has("RESEND_WEBHOOK_SECRET"),
      youtube: has("YOUTUBE_API_KEY"),
      sheetsApi: has("GOOGLE_API_KEY"),
      cron: has("CRON_SECRET"),
    },
    { status: database ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
