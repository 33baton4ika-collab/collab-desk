import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { runJob } from "@/lib/jobs";
import { SANDBOX_LIMITS, cleanupInactiveSandboxes, evictOverCap } from "@/lib/workspace";

/** Daily: delete demo sandboxes idle for 7+ days and enforce the global cap. */
export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = await getDb();
  const result = await runJob(db, "cleanup_sandboxes", async () => ({
    inactiveDeleted: await cleanupInactiveSandboxes(db),
    overCapDeleted: await evictOverCap(db, SANDBOX_LIMITS.maxSandboxes),
  }));
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
