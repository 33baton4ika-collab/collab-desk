import { eq } from "drizzle-orm";
import type { DB } from "@/db/client";
import { jobRuns } from "@/db/schema";

/** Run a background job and record start, result and error in job_runs. Never throws. */
export async function runJob<T extends Record<string, unknown>>(db: DB, job: string, fn: () => Promise<T>) {
  const [run] = await db.insert(jobRuns).values({ job }).returning({ id: jobRuns.id });
  try {
    const stats = await fn();
    await db.update(jobRuns).set({ finishedAt: new Date(), ok: true, stats }).where(eq(jobRuns.id, run.id));
    return { ok: true as const, stats };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error(`[job:${job}] failed`, e);
    await db.update(jobRuns).set({ finishedAt: new Date(), ok: false, error }).where(eq(jobRuns.id, run.id));
    return { ok: false as const, error };
  }
}
