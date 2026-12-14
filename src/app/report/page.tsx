import { Suspense } from "react";
import { Card } from "@/components/card";
import { listReports, type WeeklyReport } from "@/lib/analytics/report";
import { requireWorkspace } from "@/lib/current-workspace";
import { fmtDate, fmtInt } from "@/lib/format";
import { SAVINGS_DEFAULTS, savings, waveEstimate } from "@/lib/analytics/effect";
import { fmtRomi, moneyForPeriod } from "@/lib/deals/deals";
import Link from "next/link";
import { BuildButton } from "./build-button";

export const metadata = { title: "Звіт для керівника · Collab Desk" };

export default function ReportPage() {
  return (
    <main className="max-w-3xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Звіт для керівника</h1>
          <p className="text-sm text-ink-2">Листи, відповіді й гроші за 7 днів і до трьох висновків. Текст складено лише з порахованих фактів, без ШІ.</p>
        </div>
        <BuildButton />
      </header>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[24px] bg-surface/60" />}>
        <Reports />
      </Suspense>
    </main>
  );
}

const TONES = ["bg-sky text-sky-ink", "bg-lilac text-lilac-ink", "bg-mint text-mint-ink", "bg-cream text-cream-ink"] as const;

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
  const money = await moneyForPeriod(db, ws.id, r.weekStart, r.weekEnd);
  return (
    <div className="space-y-4">
      <Card title={`Тиждень ${fmtDate(r.weekStart)} – ${fmtDate(r.weekEnd)}`} action={<span className="text-xs text-ink-2">зібрано {fmtDate(latest.createdAt, true)}</span>}>
        <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {r.numbers.map((n, i) => (
            <div key={n.label} className={`flex min-h-28 flex-col justify-between rounded-[20px] p-3.5 ${TONES[i % TONES.length]}`}>
              <dt className="text-xs">{n.label}</dt>
              <div>
                <dd className="text-[1.75rem] font-semibold leading-none tabular-nums">{n.thisWeek}</dd>
                <dd className="mt-1 text-[11px] opacity-80">{delta(n.thisWeek, n.prevWeek)}</dd>
              </div>
            </div>
          ))}
        </dl>
        <WeekMoney m={money} />
        <WeekSavings sent={r.numbers.find((n) => n.label.startsWith("Надіслано"))?.thisWeek ?? 0} settings={ws.settings} />
        <h3 className="mt-6 text-sm font-semibold">Головні висновки</h3>
        <ol className="mt-2 space-y-2">
          {r.insights.map((t, i) => (
            <li key={i} className="flex gap-3 rounded-[18px] bg-surface-2 p-3 text-sm">
              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-surface">{i + 1}</span>
              <span className="pt-0.5">{plain(t)}</span>
            </li>
          ))}
        </ol>
        <div className="mt-4 rounded-[18px] bg-cream p-3 text-cream-ink">
          <h3 className="text-sm font-semibold">Застереження</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-xs">
            {r.caveats.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </div>
      </Card>
      {older.length > 0 && (
        <p className="text-xs text-ink-2">Попередні звіти: {older.map((o) => fmtDate(o.createdAt, true)).join(", ")}</p>
      )}
    </div>
  );
}

/** What the week's outreach would have cost by hand, from the same estimate as the dashboard. */
function WeekSavings({ sent, settings }: { sent: number; settings: Parameters<typeof savings>[0] }) {
  if (!sent) return null;
  const w = waveEstimate(50);
  const manual = (w.manualMinutes * sent) / 50;
  const tool = (w.toolMinutes * sent) / 50;
  const rate = settings.hourlyRate ?? SAVINGS_DEFAULTS.hourlyRate;
  const t = (m: number) => (m >= 90 ? `${fmtInt(Math.round(m / 60))} год` : `${fmtInt(Math.round(m))} хв`);
  const money = Math.round((((manual - tool) / 60) * rate) / 100) * 100;
  return (
    <div className="mt-4 rounded-[18px] bg-ink p-3.5 text-sm text-surface">
      <span className="font-semibold">Економія за тиждень:</span> {t(manual - tool)} ≈ {fmtInt(money)} ₴. {fmtInt(sent)} листів вручну забрали б{" "}
      {t(manual)}, з Collab Desk — {t(tool)}. За рік за поточних налаштувань: {fmtInt(savings(settings).year.savedMoney)} ₴.
    </div>
  );
}

/** Reports built before the plain-language wording are stored with statistics jargon: soften it on display. */
function plain(t: string): string {
  return t
    .replace(/навіть нижня межа інтервалу/g, "навіть у гіршому разі")
    .replace(/\(([^()]*?), p = [<\d,.]+\)/g, "($1; різниця не схожа на випадковість)")
    .replace(/Різниця витримує поправку на множинні порівняння\./g, "Різниця не схожа на випадковість.");
}

/** The money side of the week: integrations that came out, what they cost and what their promo codes brought in. */
function WeekMoney({ m }: { m: Awaited<ReturnType<typeof moneyForPeriod>> }) {
  const w = m.week;
  const t = m.total;
  const uah = (n: number) => `${fmtInt(n)} ₴`;
  const tile = "flex min-h-24 flex-col justify-between rounded-[20px] p-3.5";
  return (
    <section className="mt-6" aria-label="Гроші за тиждень">
      <h3 className="text-sm font-semibold">Гроші</h3>
      {w.published === 0 ? (
        <p className="mt-1 text-sm text-ink-2">Цього тижня інтеграції не виходили.</p>
      ) : (
        <dl className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className={`${tile} bg-surface-2`}>
            <dt className="text-xs text-ink-2">Гонорари інтеграцій, що вийшли</dt>
            <dd className="text-xl font-semibold tabular-nums">{uah(w.fees)}</dd>
          </div>
          <div className={`${tile} bg-ink text-surface`}>
            <dt className="text-xs opacity-70">Виручка за промокодами</dt>
            <dd className="text-xl font-semibold tabular-nums">{uah(w.revenue)}</dd>
            <dd className="text-[11px] opacity-70">{fmtInt(w.orders)} замовл.</dd>
          </div>
          <div className={`${tile} ${w.revenue - w.fees >= 0 ? "bg-mint text-mint-ink" : "bg-rose text-rose-ink"}`}>
            <dt className="text-xs">{w.revenue - w.fees >= 0 ? "Заробили понад гонорари" : "Втратили на гонорарах"}</dt>
            <dd className="text-xl font-semibold tabular-nums">{uah(Math.abs(w.revenue - w.fees))}</dd>
          </div>
          <div className={`${tile} bg-cream text-cream-ink`}>
            <dt className="text-xs">Окупність тижня</dt>
            <dd className="text-xl font-semibold tabular-nums">{w.romi === null ? "—" : fmtRomi(w.romi)}</dd>
          </div>
        </dl>
      )}
      <p className="mt-2 text-xs text-ink-2">
        {w.best && <>Найкраще окупилась інтеграція {w.best.name} ({fmtRomi(w.best.romi)}){w.worst ? <>, найгірше — {w.worst.name} ({fmtRomi(w.worst.romi)})</> : null}. </>}
        За весь час: бюджет {uah(t.budget)}, виручка за промокодами {uah(t.revenue)}, окупність {t.romi === null ? "—" : fmtRomi(t.romi)}, окупились {t.paidOff} з {t.sold}.{" "}
        <Link href="/money" className="underline underline-offset-2">Детальніше</Link>
      </p>
    </section>
  );
}
