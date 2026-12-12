import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { runFollowupsAll } from "@/lib/followup/run";
import { runJob } from "@/lib/jobs";

export const maxDuration = 60;

/** Daily: who is due for a follow-up today, and who goes to "no response". */
export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = await getDb();
  const result = await runJob(db, "followups", () => runFollowupsAll(db));
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
