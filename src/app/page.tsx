import Link from "next/link";
import { Suspense } from "react";
import { Card, Stat } from "@/components/card";
import { FunnelChart } from "@/components/funnel-chart";
import { requireWorkspace } from "@/lib/current-workspace";
import { STATUS_LABEL } from "@/lib/funnel/statuses";
import { PLATFORM_LABEL, fmtDate, fmtInt, fmtPct } from "@/lib/format";
import { getDashboard } from "@/lib/queries/dashboard";
import { FollowupButton } from "./followup-button";

export const metadata = { title: "Дашборд · Collab Desk" };
// preparing follow-ups makes AI calls
export const maxDuration = 60;

export default function DashboardPage() {
  return (
    <main className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Дашборд</h1>
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-busy className="grid animate-pulse gap-4 sm:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-24 rounded-lg bg-line/60" />)}
      <div className="h-72 rounded-lg bg-line/60 sm:col-span-4" />
    </div>
  );
}

const ACTOR = { user: "вручну", system: "автоматично", webhook: "вебхук", bot: "бот" } as const;

async function Dashboard() {
  const { db, ws } = await requireWorkspace();
  const d = await getDashboard(db, ws.id, new Date(), ws.settings.timezone);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Блогерів у базі" value={fmtInt(d.kpi.total)} />
        <Stat label="Написали" value={fmtInt(d.kpi.contacted)} sub={`${fmtPct(d.kpi.total ? d.kpi.contacted / d.kpi.total : null)} бази`} />
        <Stat label="Відповіли" value={fmtInt(d.kpi.replied)} sub={`${fmtPct(d.kpi.replyRate)} з тих, кому написали`} />
        <Stat label="Домовились" value={fmtInt(d.kpi.agreed)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Воронка" className="lg:col-span-2">
          <FunnelChart funnel={d.funnel} />
        </Card>

        <div className="space-y-4">
          <Card title="Сьогодні" action={<span className="text-xs text-ink-2">{fmtDate(new Date())}</span>}>
            <ul className="space-y-2 text-sm">
              <li className="flex justify-between gap-2">
                <span>Нагадувань пора надіслати</span>
                <span className="font-medium tabular-nums">{d.followups.length}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span>Листів чекають схвалення</span>
                <span className="font-medium tabular-nums">{d.queue.drafts}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span>
                  <span aria-hidden className="mr-1 text-serious">▲</span>
                  На ручній перевірці
                </span>
                <span className="font-medium tabular-nums">{d.queue.needsReview}</span>
              </li>
            </ul>
            <Link href="/queue" className="mt-3 inline-block text-sm underline-offset-2 hover:underline">Відкрити чергу схвалення →</Link>
          </Card>

          {d.failedStats.length > 0 && (
            <Card title={<><span aria-hidden className="mr-1 text-critical">●</span>Статистика не оновилась</>}>
              <ul className="space-y-1.5 text-sm">
                {d.failedStats.map((f) => (
                  <li key={f.bloggerId}>
                    <Link href={`/bloggers/${f.bloggerId}`} className="underline-offset-2 hover:underline">{f.name}</Link>
                    <div className="text-xs text-ink-2">{f.error}</div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Кому пора нагадати" action={d.followups.length > 0 ? <FollowupButton count={d.followups.length} /> : <span className="text-xs text-ink-2">0 сьогодні</span>}>
          {d.followups.length === 0 ? (
            <p className="text-sm text-ink-2">На сьогодні нагадувань немає.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {d.followups.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 py-2">
                  <Link href={`/bloggers/${f.bloggerId}`} className="min-w-0 truncate hover:underline">
                    {f.name} <span className="text-ink-2">@{f.handle} · {PLATFORM_LABEL[f.platform]}</span>
                  </Link>
                  <span className="shrink-0 text-xs text-ink-2">нагадування {f.step} з 2</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Останні зміни" action={<span className="text-xs text-ink-2">за 14 днів</span>}>
          {d.recent.length === 0 ? (
            <p className="text-sm text-ink-2">Змін ще не було.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {d.recent.map((r, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">
                    <Link href={`/bloggers/${r.bloggerId}`} className="hover:underline">{r.name}</Link>
                    <span className="text-ink-2"> → {STATUS_LABEL[r.toStatus]}</span>
                  </span>
                  <span className="shrink-0 text-xs text-ink-2">{fmtDate(r.at, true)} · {ACTOR[r.actor]}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
