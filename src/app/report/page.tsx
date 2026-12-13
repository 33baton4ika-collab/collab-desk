import { Suspense } from "react";
import { Card } from "@/components/card";
import { listReports, type WeeklyReport } from "@/lib/analytics/report";
import { requireWorkspace } from "@/lib/current-workspace";
import { fmtDate } from "@/lib/format";
import { BuildButton } from "./build-button";

export const metadata = { title: "Звіт для керівника · Collab Desk" };

export default function ReportPage() {
  return (
    <main className="max-w-3xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Звіт для керівника</h1>
          <p className="text-sm text-ink-2">Цифри за 7 днів і до трьох висновків. Текст складено лише з порахованих фактів, без ШІ.</p>
        </div>
        <BuildButton />
      </header>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[24px] bg-surface/60" />}>
        <Reports />
      </Suspense>
    </main>
  );
}

function delta(a: number, b: number) {
  if (a === b) return "без змін";
  return `${a > b ? "+" : "−"}${Math.abs(a - b)} до попереднього тижня`;
}

async function Reports() {
  const { db, ws } = await requireWorkspace();
  const list = await listReports(db, ws.id);
  if (!list.length) return <p className="text-sm text-ink-2">Звітів ще не було. Натисніть «Зібрати звіт за тиждень».</p>;
  const [latest, ...older] = list;
  const r = latest.content as WeeklyReport;
  return (
    <div className="space-y-4">
      <Card title={`Тиждень ${fmtDate(r.weekStart)} – ${fmtDate(r.weekEnd)}`} action={<span className="text-xs text-ink-2">зібрано {fmtDate(latest.createdAt, true)}</span>}>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {r.numbers.map((n) => (
            <div key={n.label}>
              <dt className="text-xs text-ink-2">{n.label}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{n.thisWeek}</dd>
              <dd className="text-xs text-ink-2">{delta(n.thisWeek, n.prevWeek)}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-5 text-sm font-medium">Головні висновки</h3>
        <ol className="mt-1 list-decimal space-y-1.5 pl-5 text-sm">
          {r.insights.map((t, i) => <li key={i}>{t}</li>)}
        </ol>
        <h3 className="mt-4 text-sm font-medium">Застереження</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-ink-2">
          {r.caveats.map((t, i) => <li key={i}>{t}</li>)}
        </ul>
      </Card>
      {older.length > 0 && (
        <p className="text-xs text-ink-2">Попередні звіти: {older.map((o) => fmtDate(o.createdAt, true)).join(", ")}</p>
      )}
    </div>
  );
}
