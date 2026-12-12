import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { runFollowupsAll } from "@/lib/followup/run";
import { runJob } from "@/lib/jobs";
import { appUrl, botFromEnv } from "@/lib/telegram/client";
import { sendDailyDigests } from "@/lib/telegram/notify";

export const maxDuration = 60;

/** Daily: who is due for a follow-up today, who goes to "no response", then the Telegram digest. */
export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = await getDb();
  const result = await runJob(db, "followups", async () => {
    const followups = await runFollowupsAll(db);
    // morning digest after the follow-up queue is up to date
    const telegram = await sendDailyDigests(db, botFromEnv(), appUrl());
    return { ...followups, telegramDigests: telegram.sent };
  });
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
