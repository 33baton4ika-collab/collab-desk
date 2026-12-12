import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bloggers, followupTasks, statusHistory, workspaces } from "@/db/schema";
import { daysBetween, planFollowups, type FollowupInput } from "@/lib/followup/rules";
import { runFollowupsForWorkspace } from "@/lib/followup/run";
import { createDemoSandbox } from "@/lib/workspace";
import { createTestDb } from "../helpers/db";

const S = { followupAfterDays: 5, maxFollowups: 2, timezone: "Europe/Kyiv" };
const NOW = new Date("2026-12-12T08:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const row = (o: Partial<FollowupInput>): FollowupInput => ({ bloggerId: "b", status: "sent", sent: [{ kind: "initial", sentAt: daysAgo(6) }], taskSteps: [], ...o });

describe("planFollowups", () => {
  it("first follow-up after N days of silence", () => {
    expect(planFollowups([row({})], S, NOW)).toEqual({ createTasks: [{ bloggerId: "b", step: 1, dueDate: "2026-12-12" }], markNoResponse: [] });
  });
  it("nothing before N days", () => {
    expect(planFollowups([row({ sent: [{ kind: "initial", sentAt: daysAgo(4) }] })], S, NOW).createTasks).toEqual([]);
  });
  it("counts from the LAST touch, not the first message", () => {
    const r = row({ sent: [{ kind: "initial", sentAt: daysAgo(20) }, { kind: "followup_1", sentAt: daysAgo(2) }], taskSteps: [1] });
    expect(planFollowups([r], S, NOW).createTasks).toEqual([]);
  });
  it("second follow-up, then 'no response' after the maximum", () => {
    const one = row({ sent: [{ kind: "initial", sentAt: daysAgo(20) }, { kind: "followup_1", sentAt: daysAgo(6) }], taskSteps: [1] });
    expect(planFollowups([one], S, NOW).createTasks[0].step).toBe(2);
    const two = row({ sent: [{ kind: "initial", sentAt: daysAgo(20) }, { kind: "followup_1", sentAt: daysAgo(12) }, { kind: "followup_2", sentAt: daysAgo(6) }], taskSteps: [1, 2] });
    expect(planFollowups([two], S, NOW)).toEqual({ createTasks: [], markNoResponse: ["b"] });
  });
  it("stops as soon as the blogger replied or declined", () => {
    for (const status of ["replied", "declined", "agreed", "no_response"] as const) {
      expect(planFollowups([row({ status })], S, NOW)).toEqual({ createTasks: [], markNoResponse: [] });
    }
  });
  it("an existing task for the step is not duplicated (cron runs twice)", () => {
    expect(planFollowups([row({ taskSteps: [1] })], S, NOW).createTasks).toEqual([]);
  });
  it("counts calendar days in the workspace timezone", () => {
    // 23:30 Kyiv on day 1 → 00:30 Kyiv on day 2 is one calendar day, not zero
    expect(daysBetween(new Date("2026-12-10T21:30:00Z"), new Date("2026-12-10T22:30:00Z"), "Europe/Kyiv")).toBe(1);
  });
});

describe("runFollowupsForWorkspace (real Postgres)", () => {
  it("is idempotent and consistent with the demo data", async () => {
    const db = await createTestDb();
    const r = await createDemoSandbox(db, { now: NOW });
    if (!r.ok) throw new Error();
    const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, r.id));
    const tasksBefore = await db.$count(followupTasks, eq(followupTasks.workspaceId, ws.id));
    const first = await runFollowupsForWorkspace(db, ws, NOW);
    const second = await runFollowupsForWorkspace(db, ws, NOW);
    expect(second).toEqual({ tasksCreated: 0, noResponse: 0 });
    expect(await db.$count(followupTasks, eq(followupTasks.workspaceId, ws.id))).toBe(tasksBefore + first.tasksCreated);
    // every no_response status change is in the history
    const nr = await db.select({ id: bloggers.id }).from(bloggers).where(eq(bloggers.status, "no_response"));
    for (const b of nr.slice(0, 20)) expect(await db.$count(statusHistory, eq(statusHistory.bloggerId, b.id))).toBeGreaterThan(0);
  });
});
