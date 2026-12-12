import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { runJob } from "@/lib/jobs";
import { refreshYoutubeAll } from "@/lib/stats/refresh";

export const maxDuration = 60;

/** Weekly YouTube refresh. Telegram is refreshed by the Playwright worker in GitHub Actions. */
export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = await getDb();
  const result = await runJob(db, "youtube_stats", () => refreshYoutubeAll(db, process.env.YOUTUBE_API_KEY));
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
