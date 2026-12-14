import { and, count, eq, inArray, isNotNull, ne, notInArray, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggerStats, bloggers, followupTasks, importBatches, messageChecks, messages, reports, statusHistory } from "@/db/schema";

/**
 * Before/after: actions Collab Desk did instead of a person, times an ASSUMED manual duration.
 * The assumptions are shown next to the result; they are estimates, not measurements.
 */
export const MANUAL_MINUTES = {
  importRow: { minutes: 1, label: "внести блогера в таблицю, перевірити на дубль" },
  statsRefresh: { minutes: 3, label: "відкрити профіль і переписати цифри" },
  draft: { minutes: 6, label: "написати персональний лист" },
  check: { minutes: 1, label: "перечитати лист на помилки (за кожну перевірку)" },
  autoStatus: { minutes: 1, label: "оновити статус у таблиці" },
  followupPlanned: { minutes: 2, label: "з'ясувати, кому пора нагадати" },
  report: { minutes: 30, label: "звести тижневий звіт" },
} as const;

export const COLLAB_MINUTES = {
  approve: { minutes: 0.5, label: "прочитати й схвалити лист" },
  manualReview: { minutes: 1, label: "переглянути автовиправлення («було → стало») і схвалити" },
  markReply: { minutes: 0.2, label: "натиснути «Відповів»" },
} as const;

export async function automationEffect(db: DB, workspaceId: string) {
  const inWs = (col: typeof bloggerStats.bloggerId | typeof statusHistory.bloggerId) => sql`${col} in (select id from ${bloggers} where ${bloggers.workspaceId} = ${workspaceId})`;
  const [[imp], [st], [dr], [ch], [auto], [fu], [rep], [flagged], [approved]] = await Promise.all([
    db.select({ n: sql<number>`coalesce(sum(${importBatches.total}), 0)::int` }).from(importBatches).where(eq(importBatches.workspaceId, workspaceId)),
    db.select({ n: count() }).from(bloggerStats).where(and(inWs(bloggerStats.bloggerId), ne(bloggerStats.source, "manual"))),
    db.select({ n: count() }).from(messages).where(and(eq(messages.workspaceId, workspaceId), notInArray(messages.model, ["demo-synthetic"]), isNotNull(messages.model))),
    db.select({ n: count() }).from(messageChecks).where(sql`${messageChecks.messageId} in (select id from ${messages} where ${messages.workspaceId} = ${workspaceId})`),
    db.select({ n: count() }).from(statusHistory).where(and(inWs(statusHistory.bloggerId), inArray(statusHistory.actor, ["system", "webhook"]))),
    db.select({ n: count() }).from(followupTasks).where(eq(followupTasks.workspaceId, workspaceId)),
    db.select({ n: count() }).from(reports).where(eq(reports.workspaceId, workspaceId)),
    db.select({ n: count() }).from(messages).where(and(eq(messages.workspaceId, workspaceId), eq(messages.status, "needs_review"))),
    db.select({ n: count() }).from(messages).where(and(eq(messages.workspaceId, workspaceId), isNotNull(messages.approvedAt))),
  ]);
  const actions = [
    { key: "importRow", n: imp.n },
    { key: "statsRefresh", n: st.n },
    { key: "draft", n: dr.n },
    { key: "check", n: ch.n },
    { key: "autoStatus", n: auto.n },
    { key: "followupPlanned", n: fu.n },
    { key: "report", n: rep.n },
  ] as const;
  const saved = actions.reduce((s, a) => s + a.n * MANUAL_MINUTES[a.key].minutes, 0);
  const spent = approved.n * COLLAB_MINUTES.approve.minutes + flagged.n * COLLAB_MINUTES.manualReview.minutes;
  return { actions: actions.map((a) => ({ ...a, ...MANUAL_MINUTES[a.key] })), savedMinutes: saved, humanMinutes: spent };
}

/** One outreach wave to `n` bloggers: manual routine vs Collab Desk, from the same assumptions. */
export function waveEstimate(n: number, { replyRate = 0.25, flaggedShare = 0.2 } = {}) {
  const followups = n * (1 - replyRate) * 1.6; // most silent bloggers get one or two reminders
  const manual =
    n * (MANUAL_MINUTES.importRow.minutes + MANUAL_MINUTES.statsRefresh.minutes + MANUAL_MINUTES.draft.minutes + MANUAL_MINUTES.check.minutes) +
    followups * (MANUAL_MINUTES.draft.minutes / 2 + MANUAL_MINUTES.followupPlanned.minutes) +
    n * 2 * MANUAL_MINUTES.autoStatus.minutes +
    MANUAL_MINUTES.report.minutes;
  const tool =
    (n + followups) * COLLAB_MINUTES.approve.minutes +
    (n + followups) * flaggedShare * COLLAB_MINUTES.manualReview.minutes +
    n * replyRate * COLLAB_MINUTES.markReply.minutes;
  return { manualMinutes: Math.round(manual), toolMinutes: Math.round(tool) };
}

export const SAVINGS_DEFAULTS = { hourlyRate: 250, bloggersPerMonth: 200 } as const;
const WAVE = 50;
const WORK_HOURS_PER_MONTH = 168;

/**
 * Hours and money per month and per year: the 50-blogger wave scaled to the team's monthly volume,
 * priced at the marketer's hourly rate. Same assumptions as the wave estimate, shown next to the result.
 */
export function savings(
  settings: { hourlyRate?: number; bloggersPerMonth?: number },
  { replyRate = 0.25 }: { replyRate?: number } = {},
) {
  const rate = settings.hourlyRate ?? SAVINGS_DEFAULTS.hourlyRate;
  const volume = settings.bloggersPerMonth ?? SAVINGS_DEFAULTS.bloggersPerMonth;
  const wave = waveEstimate(WAVE, { replyRate });
  const scale = volume / WAVE;
  const manualHours = (wave.manualMinutes * scale) / 60;
  const toolHours = (wave.toolMinutes * scale) / 60;
  const savedHours = manualHours - toolHours;
  // an estimate: whole hours and hundreds of hryvnias, no false precision
  const money = (h: number) => Math.round((h * rate) / 100) * 100;
  return {
    rate,
    volume,
    month: {
      manualHours: Math.round(manualHours),
      toolHours: Math.round(toolHours),
      savedHours: Math.round(savedHours),
      manualMoney: money(manualHours),
      toolMoney: money(toolHours),
      savedMoney: money(savedHours),
    },
    year: { savedHours: Math.round(savedHours * 12), savedMoney: money(savedHours * 12) },
    /** Share of a full-time marketer's month the routine took before. */
    fteBefore: manualHours / WORK_HOURS_PER_MONTH,
    workDaysSaved: Math.round(savedHours / 8),
  };
}
