import Link from "next/link";
import { Suspense } from "react";
import { Card } from "@/components/card";
import { requireWorkspace } from "@/lib/current-workspace";
import { PAYMENT_LABEL, costPerOrder, fmtRomi, moneyOverview, type Group } from "@/lib/deals/deals";
import { PLATFORM_LABEL, fmtCompact, fmtInt, plural } from "@/lib/format";
import { nicheLabel } from "@/lib/messages/render";

export const metadata = { title: "Інтеграції та гроші · Collab Desk" };

const uah = (n: number | null) => (n === null ? "—" : `${fmtInt(n)} ₴`);
/** Fewer finished integrations than this in a group: shown, but no conclusion drawn. */
const MIN_PUBLISHED = 3;

export default function MoneyPage() {
  return (
    <main className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Інтеграції та гроші</h1>
        <p className="max-w-2xl text-sm text-ink-2">
          Що відбувається після «Домовились»: скільки коштують інтеграції, що вже оплачено і скільки вони заробили. У кожного блогера свій
          промокод, тож продажі з нього — результат саме його інтеграції. Окупність = (виручка − гонорар) / гонорар: +50% означає, що
          кожна вкладена гривня повернулась і принесла ще 50 копійок.
        </p>
      </header>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[24px] bg-surface/60" />}>
        <Money />
      </Suspense>
    </main>
  );
}

async function Money() {
  const { db, ws } = await requireWorkspace();
  const m = await moneyOverview(db, ws.id);
  if (m.list.length === 0) {
    return (
      <p className="text-sm text-ink-2">
        Угод ще немає. Відкрийте блогера зі статусом «Домовились» і заповніть блок «Угода й результат»: гонорар, оплату, а після виходу
        перегляди.
      </p>
    );
  }
  const t = m.totals;
  const best = m.bySize.filter((g) => g.published >= MIN_PUBLISHED && g.cpm !== null).sort((a, b) => a.cpm! - b.cpm!)[0];
  const bestRomi = m.bySize.filter((g) => g.sold >= MIN_PUBLISHED && g.romi !== null).sort((a, b) => b.romi! - a.romi!)[0];
  const niches = m.byNiche.filter((g) => g.romi !== null && g.sold >= 2).sort((a, b) => b.romi! - a.romi!);
  const topNiche = niches.length >= 2 ? niches[0] : null;
  const lowNiche = niches.length >= 2 ? niches[niches.length - 1] : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Tile tone="bg-sky text-sky-ink" label="Бюджет на інтеграції" value={uah(t.budget)} note={`${t.deals} ${plural(t.deals, ["угода", "угоди", "угод"])}`} />
        <Tile tone="bg-mint text-mint-ink" label="Оплачено повністю" value={uah(t.paid)} />
        <Tile tone="bg-rose text-rose-ink" label="Ще не закрито оплатою" value={uah(t.unpaid + t.prepaid)} note={t.prepaid ? `з них ${uah(t.prepaid)} — угоди з передоплатою` : undefined} />
        <Tile tone="bg-lilac text-lilac-ink" label="Ціна 1000 переглядів" value={uah(t.cpm)} note={`${t.published} ${plural(t.published, ["інтеграція", "інтеграції", "інтеграцій"])}, ${fmtCompact(t.views)} переглядів`} />
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Tile tone="bg-ink text-surface" label="Виручка за промокодами" value={uah(t.revenue)} note={`${fmtInt(t.orders)} ${plural(t.orders, ["замовлення", "замовлення", "замовлень"])}`} />
        <Tile tone={t.profit >= 0 ? "bg-mint text-mint-ink" : "bg-rose text-rose-ink"} label={t.profit >= 0 ? "Заробили понад гонорари" : "Втратили на гонорарах"} value={uah(Math.abs(t.profit))} note={`гонорари цих інтеграцій ${uah(t.salesFee)}`} />
        <Tile tone="bg-cream text-cream-ink" label="Окупність" value={t.romi === null ? "—" : fmtRomi(t.romi)} note={`окупились ${t.paidOff} з ${t.sold}`} />
        <Tile tone="bg-surface text-ink card-shadow" label="Один клієнт коштував" value={uah(costPerOrder(t.salesFee, t.orders))} note="гонорар ÷ замовлення" />
      </div>

      {(bestRomi || best) && (
        <Card title="Висновок">
          {bestRomi && (
            <p className="mb-2 text-sm">
              {Math.abs(bestRomi.romi! - (t.romi ?? 0)) < 0.1 ? (
                <>
                  Найстабільніше окупаються автори з аудиторією <span className="font-medium">{bestRomi.label}</span>:{" "}
                  <span className="font-medium">{fmtRomi(bestRomi.romi!)}</span> на {bestRomi.sold} {plural(bestRomi.sold, ["інтеграції", "інтеграціях", "інтеграціях"])},
                  на рівні середнього ({t.romi === null ? "—" : fmtRomi(t.romi)}).
                </>
              ) : bestRomi.romi! > (t.romi ?? 0) ? (
                <>
                  Найкраще окупаються автори з аудиторією <span className="font-medium">{bestRomi.label}</span>:{" "}
                  <span className="font-medium">{fmtRomi(bestRomi.romi!)}</span> проти {t.romi === null ? "—" : fmtRomi(t.romi)} у середньому (
                  {bestRomi.sold} {plural(bestRomi.sold, ["інтеграція", "інтеграції", "інтеграцій"])}).
                </>
              ) : (
                <>
                  Серед груп, де вистачає даних, найкраще окупаються автори з аудиторією <span className="font-medium">{bestRomi.label}</span>:{" "}
                  <span className="font-medium">{fmtRomi(bestRomi.romi!)}</span> ({bestRomi.sold} {plural(bestRomi.sold, ["інтеграція", "інтеграції", "інтеграцій"])}).
                  Середнє ({t.romi === null ? "—" : fmtRomi(t.romi)}) підняли кілька поодиноких дуже вдалих інтеграцій: на них план не будуємо.
                </>
              )}
              {topNiche && (
                <> Серед ніш найбільше продає «{topNiche.label}» ({fmtRomi(topNiche.romi!)}), найгірше — «{lowNiche!.label}» ({fmtRomi(lowNiche!.romi!)}).</>
              )}
            </p>
          )}
        </Card>
      )}
      {best && (
        <Card title="Охоплення">
          <p className="text-sm">
            Найдешевші перегляди дають автори з аудиторією <span className="font-medium">{best.label}</span>: 1000 переглядів коштує{" "}
            <span className="font-medium">{uah(best.cpm)}</span> проти {uah(t.cpm)} у середньому ({best.published} {plural(best.published, ["інтеграція", "інтеграції", "інтеграцій"])}).
            {bestRomi && bestRomi.key !== best.key
              ? " Але дешеві перегляди ще не означають продажі: дивіться окупність."
              : " І за продажами ця група теж найкраща, тож таких блогерів варто брати в план першими."}
          </p>
        </Card>
      )}

      <h2 className="pt-2 text-lg font-semibold">Окупність: де інтеграції продають</h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card title="За розміром аудиторії"><RomiBars groups={m.bySize} /></Card>
        <Card title="За нішею"><RomiBars groups={[...m.byNiche].sort((a, b) => (b.romi ?? -Infinity) - (a.romi ?? -Infinity))} /></Card>
        <Card title="За платформою"><RomiBars groups={[...m.byPlatform].sort((a, b) => (b.romi ?? -Infinity) - (a.romi ?? -Infinity))} /></Card>
      </div>
      <p className="-mt-2 text-xs text-ink-2">
        Праворуч від нуля — окупились, ліворуч — ні. Порожні смужки: менше {MIN_PUBLISHED} інтеграцій з продажами, висновків не робимо.
        Виручка — сума замовлень за промокодом зі звіту магазину; собівартість товару тут не врахована.
      </p>

      <h2 className="pt-2 text-lg font-semibold">Ціна 1000 переглядів: де охоплення дешевше</h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card title="За розміром аудиторії"><CpmBars groups={m.bySize} avg={t.cpm} /></Card>
        <Card title="За нішею"><CpmBars groups={m.byNiche} avg={t.cpm} /></Card>
        <Card title="За платформою"><CpmBars groups={m.byPlatform} avg={t.cpm} /></Card>
      </div>
      <p className="-mt-2 text-xs text-ink-2">
        Смужка: ціна 1000 переглядів, коротша — вигідніше. Пунктир — середнє. Порожні смужки: менше {MIN_PUBLISHED} інтеграцій, висновків не
        робимо.
      </p>

      <Card title="Усі угоди" subtitle="Праворуч окупність: від найприбутковішої до збиткової; ті, що ще не вийшли, унизу">
        <ul className="divide-y divide-line">
          {m.list.map((r) => (
            <li key={r.id} className="py-2.5 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <Link href={`/bloggers/${r.bloggerId}`} className="min-w-0 truncate font-medium hover:underline">{r.name}</Link>
                {r.romi !== null ? (
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${r.romi >= 0 ? "bg-mint text-mint-ink" : "bg-rose text-rose-ink"}`}>
                    {fmtRomi(r.romi)}
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-ink-2">{r.views ? "продажів ще немає" : "ще не вийшла"}</span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-2">
                <span>{PLATFORM_LABEL[r.platform]}{r.niche ? ` · ${nicheLabel(r.niche)}` : ""}</span>
                <span className="tabular-nums">гонорар {uah(r.fee)}</span>
                <span className={r.payment === "paid" ? "text-mint-ink dark:text-ink" : r.payment === "unpaid" ? "text-rose-ink dark:text-ink" : ""}>{PAYMENT_LABEL[r.payment]}</span>
                {r.views ? <span className="tabular-nums">{fmtCompact(r.views)} переглядів · {uah(r.cpm)} / 1000</span> : null}
                {r.promoCode && <span className="font-mono">{r.promoCode}</span>}
                {r.revenue !== null && <span className="tabular-nums">{fmtInt(r.orders ?? 0)} замовл. · виручка {uah(r.revenue)}</span>}
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Tile({ tone, label, value, note }: { tone: string; label: string; value: string; note?: string }) {
  return (
    <div className={`flex min-h-28 flex-col justify-between rounded-[22px] p-4 ${tone}`}>
      <div className="text-xs">{label}</div>
      <div>
        <div className="mt-2 text-2xl font-semibold leading-tight tracking-tight tabular-nums">{value}</div>
        {note && <div className="mt-1 text-xs opacity-80">{note}</div>}
      </div>
    </div>
  );
}

/** One bar per group: cost per 1000 views (shorter is better), with the average as a dashed line. */
function CpmBars({ groups, avg }: { groups: Group[]; avg: number | null }) {
  const shown = groups.filter((g) => g.cpm !== null);
  if (shown.length === 0) return <p className="text-sm text-ink-2">Ще немає інтеграцій з переглядами.</p>;
  const max = Math.max(...shown.map((g) => g.cpm!), avg ?? 0) * 1.1;
  return (
    <ol className="space-y-2">
      {shown.map((g) => {
        const enough = g.published >= MIN_PUBLISHED;
        return (
          <li key={g.key} className="space-y-1" aria-label={`${g.label}: ${uah(g.cpm)} за 1000 переглядів, інтеграцій ${g.published}${enough ? "" : ", замало для висновку"}`}>
            <div className="flex justify-between gap-2 text-xs">
              <span className={enough ? "" : "text-ink-2"}>{g.label}</span>
              <span className="tabular-nums">{uah(g.cpm)} <span className="text-ink-2">({g.published})</span></span>
            </div>
            <div className="relative h-2.5 rounded-full bg-surface-2">
              {avg && <span aria-hidden className="absolute -inset-y-1 border-l border-dashed border-axis" style={{ left: `${(avg / max) * 100}%` }} />}
              <span
                aria-hidden
                className={`absolute inset-y-0 left-0 rounded-full ${enough ? "bg-series-1" : "border border-axis bg-surface"}`}
                style={{ width: `${(g.cpm! / max) * 100}%` }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Payback per group around zero: right of the line paid off, left did not. */
function RomiBars({ groups }: { groups: Group[] }) {
  const shown = groups.filter((g) => g.romi !== null);
  if (shown.length === 0) return <p className="text-sm text-ink-2">Ще немає інтеграцій з продажами за промокодом.</p>;
  const lo = Math.min(-0.5, ...shown.map((g) => g.romi!));
  const hi = Math.max(0.5, ...shown.map((g) => g.romi!));
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100;
  return (
    <ol className="space-y-2">
      {shown.map((g) => {
        const enough = g.sold >= MIN_PUBLISHED;
        const r = g.romi!;
        const left = x(Math.min(0, r));
        const width = Math.abs(x(r) - x(0));
        return (
          <li key={g.key} className="space-y-1" aria-label={`${g.label}: окупність ${fmtRomi(r)}, інтеграцій з продажами ${g.sold}${enough ? "" : ", замало для висновку"}`}>
            <div className="flex justify-between gap-2 text-xs">
              <span className={enough ? "" : "text-ink-2"}>{g.label}</span>
              <span className="tabular-nums">{fmtRomi(r)} <span className="text-ink-2">({g.sold})</span></span>
            </div>
            <div className="relative h-2.5 rounded-full bg-surface-2">
              <span aria-hidden className="absolute -inset-y-1 border-l border-axis" style={{ left: `${x(0)}%` }} />
              <span
                aria-hidden
                className={`absolute inset-y-0 rounded-full ${!enough ? "border border-axis bg-surface" : r >= 0 ? "bg-series-1" : "bg-rose-ink/70"}`}
                style={{ left: `${left}%`, width: `${Math.max(width, 1)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
