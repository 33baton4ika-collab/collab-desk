import { and, count, desc, eq, gte, inArray, lt } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggers, messages, reports, statusHistory } from "@/db/schema";
import { DEFAULT_TZ, addDays, isoDay } from "@/lib/time";
import type { Analytics } from "./index";

export type WeeklyReport = {
  weekStart: string;
  weekEnd: string;
  numbers: { label: string; thisWeek: number; prevWeek: number }[];
  insights: string[];
  caveats: string[];
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

export async function countWindow(db: DB, workspaceId: string, from: Date, to: Date) {
  const sentQ = db
    .select({ n: count() })
    .from(messages)
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.status, "sent"), gte(messages.sentAt, from), lt(messages.sentAt, to)));
  const statusQ = (statuses: ("replied" | "agreed" | "published")[]) =>
    db
      .select({ n: count() })
      .from(statusHistory)
      .innerJoin(bloggers, eq(statusHistory.bloggerId, bloggers.id))
      .where(and(eq(bloggers.workspaceId, workspaceId), inArray(statusHistory.toStatus, statuses), gte(statusHistory.at, from), lt(statusHistory.at, to)));
  const [[sent], [replied], [agreed], [published]] = await Promise.all([sentQ, statusQ(["replied"]), statusQ(["agreed"]), statusQ(["published"])]);
  return { sent: sent.n, replied: replied.n, agreed: agreed.n, published: published.n };
}

/**
 * Weekly summary for a manager: numbers for the last 7 days vs the 7 before, plus up to three insights.
 * Text is assembled from computed facts only (no AI), so nothing in it can be invented.
 */
export async function buildWeeklyReport(db: DB, workspaceId: string, analytics: Analytics, now = new Date(), tz = DEFAULT_TZ): Promise<WeeklyReport> {
  const end = now;
  const start = addDays(now, -7);
  const [cur, prev] = await Promise.all([countWindow(db, workspaceId, start, end), countWindow(db, workspaceId, addDays(start, -7), start)]);

  const insights: string[] = [];
  for (const f of analytics.findings.slice(0, 2)) {
    const dir = f.diff > 0 ? "частіше" : "рідше";
    insights.push(
      f.kind === "ab"
        ? `A/B-тест шаблонів: ${f.label} дає ${pct(f.rate)} відповідей проти ${pct(f.others)} в іншого варіанта (${f.n} листів, p = ${f.p.toFixed(3).replace(".", ",")}). Варто перейти на нього.`
        : `${f.dimension}: «${f.label}» відповідають ${dir} за інших (${pct(f.rate)} проти ${pct(f.others)}, ${f.n} листів). Різниця витримує поправку на множинні порівняння.`,
    );
  }
  if (analytics.bestSlot) {
    insights.push(`Найнадійніший час відправки: ${analytics.bestSlot.label} (${pct(analytics.bestSlot.rate)} відповідей, ${analytics.bestSlot.n} листів; навіть нижня межа інтервалу ${pct(analytics.bestSlot.low)}).`);
  }
  if (insights.length < 3 && analytics.ranked.length) {
    const top = analytics.ranked[0];
    insights.push(`Першим варто написати: ${top.name} (@${top.handle}), оцінка ймовірності відповіді ${pct(top.probability)}: ${top.explanation.slice(0, 2).map((e) => `${e.feature} ${e.effect >= 0 ? "+" : "−"}`).join(", ")}.`);
  }

  const caveats: string[] = [];
  if (analytics.overall.n < 100) caveats.push(`Даних поки мало (${analytics.overall.n} перших листів): висновки попередні.`);
  if (!analytics.findings.length) caveats.push("Жодна різниця між групами поки не витримує поправку на множинні порівняння.");
  caveats.push("Відповіді на листи цього тижня ще надходять, тож тижнева частка відповідей занижена.");

  return {
    weekStart: isoDay(start, tz),
    weekEnd: isoDay(end, tz),
    numbers: [
      { label: "Надіслано листів", thisWeek: cur.sent, prevWeek: prev.sent },
      { label: "Відповіли", thisWeek: cur.replied, prevWeek: prev.replied },
      { label: "Домовились", thisWeek: cur.agreed, prevWeek: prev.agreed },
      { label: "Вийшло інтеграцій", thisWeek: cur.published, prevWeek: prev.published },
    ],
    insights: insights.slice(0, 3),
    caveats,
  };
}

export async function saveReport(db: DB, workspaceId: string, r: WeeklyReport) {
  const [row] = await db.insert(reports).values({ workspaceId, weekStart: r.weekStart, content: r }).returning({ id: reports.id });
  return row.id;
}

export async function listReports(db: DB, workspaceId: string) {
  return db.select().from(reports).where(eq(reports.workspaceId, workspaceId)).orderBy(desc(reports.createdAt)).limit(10);
}
