import type { BloggerStatus } from "@/db/schema";
import { isoDay } from "@/lib/time";

export type FollowupInput = {
  bloggerId: string;
  status: BloggerStatus;
  /** sent messages of this blogger (any kind) */
  sent: { kind: "initial" | "followup_1" | "followup_2"; sentAt: Date }[];
  /** steps that already have a follow-up task (any state) */
  taskSteps: number[];
};

export type FollowupPlan = {
  createTasks: { bloggerId: string; step: number; dueDate: string }[];
  markNoResponse: string[];
};

/** Calendar days between two instants, counted in the workspace timezone. */
export function daysBetween(from: Date, to: Date, tz: string): number {
  const a = Date.parse(isoDay(from, tz));
  const b = Date.parse(isoDay(to, tz));
  return Math.round((b - a) / 86_400_000);
}

/**
 * Rules: no reply N days after the last touch → next follow-up (at most `maxFollowups`);
 * after the last follow-up and another N days of silence → "no response".
 * Pure function: the daily cron and the tests call exactly this.
 */
export function planFollowups(
  rows: FollowupInput[],
  settings: { followupAfterDays: number; maxFollowups: number; timezone: string },
  now: Date,
): FollowupPlan {
  const plan: FollowupPlan = { createTasks: [], markNoResponse: [] };
  const today = isoDay(now, settings.timezone);
  for (const r of rows) {
    if (r.status !== "sent" && r.status !== "opened") continue; // replied, declined, no_response… → stop
    if (!r.sent.some((s) => s.kind === "initial")) continue;
    const last = r.sent.reduce((a, s) => (s.sentAt > a ? s.sentAt : a), r.sent[0].sentAt);
    if (daysBetween(last, now, settings.timezone) < settings.followupAfterDays) continue;

    const followupsSent = r.sent.filter((s) => s.kind !== "initial").length;
    if (followupsSent >= settings.maxFollowups) {
      plan.markNoResponse.push(r.bloggerId);
      continue;
    }
    const step = followupsSent + 1;
    if (!r.taskSteps.includes(step)) plan.createTasks.push({ bloggerId: r.bloggerId, step, dueDate: today });
  }
  return plan;
}
