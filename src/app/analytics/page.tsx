import Link from "next/link";
import { Suspense } from "react";
import { Card, Stat } from "@/components/card";
import { RateChart } from "@/components/rate-chart";
import { getAnalytics } from "@/lib/analytics";
import { automationEffect, waveEstimate } from "@/lib/analytics/effect";
import { MIN_N } from "@/lib/analytics/stats";
import { requireWorkspace } from "@/lib/current-workspace";
import { PLATFORM_LABEL, fmtPct } from "@/lib/format";

export const metadata = { title: "Хто відповідає · Collab Desk" };

export default function AnalyticsPage() {
  return (
    <main className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Хто відповідає</h1>
        <p className="max-w-2xl text-sm text-ink-2">
          Яка частка блогерів відповіла на перший лист, з розбивкою за платформою, нішею, часом відправки тощо. Біля відсотка є
          «реальний діапазон»: на невеликій кількості листів відсоток неточний, і справжнє значення майже напевно лежить у цих межах.
          Групи, де менше {MIN_N} листів, позначені порожнім кружком: висновків із них не робимо.
        </p>
      </header>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[24px] bg-surface/60" />}>
        <Analytics />
      </Suspense>
    </main>
  );
}

const hours = (m: number) => (m >= 90 ? `${Math.round(m / 60)} год` : `${Math.round(m)} хв`);

async function Analytics() {
  const { db, ws } = await requireWorkspace();
  const [a, effect] = await Promise.all([getAnalytics(db, ws.id, ws.settings), automationEffect(db, ws.id)]);
  if (a.overall.n === 0) {
    return <p className="text-sm text-ink-2">Ще немає листів, для яких закінчився цикл нагадувань ({a.pending.days} днів). Аналізувати поки нічого.</p>;
  }
  const wave = waveEstimate(50, { replyRate: a.overall.rate || 0.25 });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Перших листів у аналізі" value={a.overall.n} sub={a.pending.n ? `ще ${a.pending.n} надіслано менше ніж ${a.pending.days} днів тому: відповідь ще може прийти, тому їх поки не рахуємо` : undefined} />
        <Stat label="Відповіли" value={fmtPct(a.overall.rate)} sub={`реальний діапазон: від ${fmtPct(a.overall.low)} до ${fmtPct(a.overall.high)}`} />
        <Stat label="Найкращий час" value={<span className="text-base">{a.bestSlot?.label ?? "мало даних"}</span>} sub={a.bestSlot ? `${fmtPct(a.bestSlot.rate)} відповідей на ${a.bestSlot.n} листах; навіть у гіршому разі ${fmtPct(a.bestSlot.low)}` : undefined} />
        <Stat label="Як точно вгадуємо, хто відповість" value={a.model.cvAuc.toFixed(2).replace(".", ",")} sub="0,5: як підкинути монетку; 1: без жодної помилки" />
      </div>

      <Card title="Що підтверджують дані">
        {a.findings.length === 0 ? (
          <p className="text-sm text-ink-2">Поки жодна різниця між групами не витримує поправку на множинні порівняння. Це нормально для невеликої вибірки.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {a.findings.map((f, i) => (
              <li key={i}>
                <span className="font-medium">{f.dimension}: {f.label}</span> — {fmtPct(f.rate)} відповідей проти {fmtPct(f.others)} в {f.kind === "ab" ? "іншого варіанта" : "інших"}
                {f.kind === "ab" && <span className="ml-1 rounded border border-line px-1 text-xs">A/B-тест</span>}
                <span className="text-ink-2"> ({f.n} листів; {f.p < 0.001 ? "майже напевно не випадковість" : f.p < 0.01 ? "дуже ймовірно не випадковість" : "ймовірно не випадковість"})</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-ink-2">
          Тут лише ті різниці, які не схожі на збіг. Якщо порівнювати десятки груп, частина «закономірностей» з’явиться випадково,
          тому програма відсіює їх суворішим порогом. Порівняння шаблонів A і B заплановане заздалегідь, тож воно перевіряється окремо.
        </p>
        <details className="mt-1 text-xs text-ink-2">
          <summary className="cursor-pointer">Для тих, хто знає статистику</summary>
          A/B-тест: тест двох часток, рівень 0,05. Решта груп: кожна проти всіх інших, поправка Бенджаміні–Хохберга (FDR 10%).
          «Реальний діапазон» — 95% довірчий інтервал Вілсона. Точність прогнозу — AUC на крос-валідації.
        </details>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {a.dims.map((d) => (
          <Card key={d.key}>
            <RateChart title={d.title} rows={d.rows} overallRate={a.overall.rate} />
          </Card>
        ))}
      </div>

      <Card
        title="Кому писати першим"
        action={<span className="text-xs text-ink-2">модель навчено на {a.model.trainedOn.n} листах, {a.model.trainedOn.replies} відповідях</span>}
      >
        <p className="mb-3 text-xs text-ink-2">
          Логістична регресія з регуляризацією на властивостях самого блогера: ніша, розмір аудиторії, платформа. День і час
          відправки не входять в оцінку, бо це не властивість блогера: для них окрема рекомендація вище. «+» означає, що ознака
          підвищує шанс відповіді порівняно з типовим блогером.
        </p>
        {a.ranked.length === 0 ? (
          <p className="text-sm text-ink-2">Нових блогерів з email немає.</p>
        ) : (
          <ol className="divide-y divide-line text-sm">
            {a.ranked.slice(0, 15).map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <span className="w-12 font-semibold tabular-nums">{fmtPct(b.probability)}</span>
                <Link href={`/bloggers/${b.id}`} className="min-w-40 flex-1 hover:underline">
                  {b.name} <span className="text-ink-2">@{b.handle} · {PLATFORM_LABEL[b.platform]}</span>
                </Link>
                <span className="flex flex-wrap gap-1.5">
                  {b.explanation.map((e) => (
                    <span key={e.feature} className="rounded-full border border-line px-2 py-0.5 text-xs">
                      {e.feature} <span className="font-medium">{e.effect >= 0.05 ? "+" : e.effect <= -0.05 ? "−" : "≈"}</span>
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card title="Було / стало">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <p className="text-sm">Хвиля аутрічу на 50 блогерів (оцінка):</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{hours(wave.manualMinutes)} → {hours(wave.toolMinutes)}</p>
            <p className="text-xs text-ink-2">вручну → з Collab Desk (людина лише читає, схвалює і виправляє позначені листи)</p>
          </div>
          <div>
            <p className="text-sm">У цій пісочниці система вже зробила за людину приблизно {hours(effect.savedMinutes)} роботи; людині лишилось ~{hours(effect.humanMinutes)}.</p>
          </div>
        </div>
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-ink-2">З чого складається оцінка (припущення, не вимірювання)</summary>
          <table className="mt-2 w-full tabular-nums">
            <thead className="text-ink-2"><tr><th className="text-left font-normal">Дія замість людини</th><th className="text-right font-normal">Скільки разів</th><th className="text-right font-normal">Хв вручну за раз</th></tr></thead>
            <tbody>
              {effect.actions.map((x) => (
                <tr key={x.key} className="border-t border-line"><td>{x.label}</td><td className="text-right">{x.n}</td><td className="text-right">{x.minutes}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      </Card>
    </div>
  );
}
