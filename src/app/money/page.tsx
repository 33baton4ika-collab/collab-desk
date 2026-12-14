import Link from "next/link";
import { Suspense } from "react";
import { Card } from "@/components/card";
import { requireWorkspace } from "@/lib/current-workspace";
import { PAYMENT_LABEL, moneyOverview, type Group } from "@/lib/deals/deals";
import { PLATFORM_LABEL, fmtCompact, fmtInt, plural } from "@/lib/format";
import { nicheLabel } from "@/lib/messages/render";

export const metadata = { title: "Інтеграції й гроші · Collab Desk" };

const uah = (n: number | null) => (n === null ? "—" : `${fmtInt(n)} ₴`);
/** Fewer finished integrations than this in a group: shown, but no conclusion drawn. */
const MIN_PUBLISHED = 3;

export default function MoneyPage() {
  return (
    <main className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Інтеграції й гроші</h1>
        <p className="max-w-2xl text-sm text-ink-2">
          Що відбувається після «Домовились»: скільки коштують інтеграції, що вже оплачено і що вони дали. Головна цифра тут — ціна
          1000 переглядів: гонорар поділений на перегляди. Чим вона нижча, тим вигідніше вкладені гроші.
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

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Tile tone="bg-sky text-sky-ink" label="Бюджет на інтеграції" value={uah(t.budget)} note={`${t.deals} ${plural(t.deals, ["угода", "угоди", "угод"])}`} />
        <Tile tone="bg-mint text-mint-ink" label="Оплачено повністю" value={uah(t.paid)} />
        <Tile tone="bg-rose text-rose-ink" label="Ще не закрито оплатою" value={uah(t.unpaid + t.prepaid)} note={t.prepaid ? `з них ${uah(t.prepaid)} — угоди з передоплатою` : undefined} />
        <Tile tone="bg-lilac text-lilac-ink" label="Ціна 1000 переглядів" value={uah(t.cpm)} note={`${t.published} ${plural(t.published, ["інтеграція", "інтеграції", "інтеграцій"])}, ${fmtCompact(t.views)} переглядів`} />
      </div>

      {best && (
        <Card title="Висновок">
          <p className="text-sm">
            Найвигідніше працюють автори з аудиторією <span className="font-medium">{best.label}</span>: 1000 переглядів коштує{" "}
            <span className="font-medium">{uah(best.cpm)}</span> проти {uah(t.cpm)} у середньому ({best.published} {plural(best.published, ["інтеграція", "інтеграції", "інтеграцій"])}). Варто
            закладати в план більше таких блогерів.
          </p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card title="За розміром аудиторії"><CpmBars groups={m.bySize} avg={t.cpm} /></Card>
        <Card title="За нішею"><CpmBars groups={m.byNiche} avg={t.cpm} /></Card>
        <Card title="За платформою"><CpmBars groups={m.byPlatform} avg={t.cpm} /></Card>
      </div>
      <p className="-mt-2 text-xs text-ink-2">
        Смужка: ціна 1000 переглядів, коротша — вигідніше. Пунктир — середнє. Порожні смужки: менше {MIN_PUBLISHED} інтеграцій, висновків не
        робимо.
      </p>

      <Card title="Усі угоди" subtitle="Праворуч ціна 1000 переглядів: від найвигіднішої до найдорожчої; ті, що ще не вийшли, унизу">
        <ul className="divide-y divide-line">
          {m.list.map((r) => (
            <li key={r.id} className="py-2.5 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <Link href={`/bloggers/${r.bloggerId}`} className="min-w-0 truncate font-medium hover:underline">{r.name}</Link>
                <span className="shrink-0 font-medium tabular-nums">{r.cpm ? `${uah(r.cpm)} / 1000` : "—"}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-2">
                <span>{PLATFORM_LABEL[r.platform]}{r.niche ? ` · ${nicheLabel(r.niche)}` : ""}</span>
                <span className="tabular-nums">{uah(r.fee)}</span>
                <span className={r.payment === "paid" ? "text-mint-ink dark:text-ink" : r.payment === "unpaid" ? "text-rose-ink dark:text-ink" : ""}>{PAYMENT_LABEL[r.payment]}</span>
                <span className="tabular-nums">{r.views ? `${fmtCompact(r.views)} переглядів` : "ще не вийшла"}</span>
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
