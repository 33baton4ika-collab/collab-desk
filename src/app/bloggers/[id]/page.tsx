import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/card";
import { IdBadge } from "@/components/id-badge";
import { CHECK_INFO } from "@/lib/messages/check-info";
import { stageScript } from "@/lib/messages/stage-scripts";
import { canChangeManually } from "@/lib/funnel/statuses";
import { requireWorkspace } from "@/lib/current-workspace";
import { fmtCompact, fmtDate, fmtInt } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/funnel/statuses";
import { getBlogger } from "@/lib/queries/bloggers";
import { ChannelBar } from "@/components/channel-bar";
import { CHANNEL_LABEL } from "@/lib/contact-channels";
import { ContactForm } from "./contact-form";
import { GenerateButton } from "./generate-button";
import { StatsControls } from "./stats-controls";
import { StatusActions } from "./status-actions";
import { StageTrack } from "@/components/stage-track";
import { DealForm } from "./deal-form";
import { PAYMENT_LABEL, costPerOrder, cpm, fmtRomi, profit, romi, workspaceCpm } from "@/lib/deals/deals";

// generating a draft makes two AI calls
export const maxDuration = 60;

const KIND = { initial: "Перший лист", followup_1: "Нагадування 1", followup_2: "Нагадування 2" } as const;
const MSG_STATUS = { draft: "чекає схвалення", needs_review: "знайдено помилки, чекає схвалення", approved: "схвалено", rejected: "відхилено", sent: "надіслано", failed: "помилка відправки" } as const;
const SOURCE = { youtube_api: "YouTube Data API", telegram_scrape: "сторінка t.me/s", manual: "введено вручну" } as const;
const ACTOR = { user: "вручну", system: "автоматично", webhook: "вебхук", bot: "бот" } as const;

export async function generateMetadata({ params }: PageProps<"/bloggers/[id]">) {
  const { id } = await params;
  const { db, ws } = await requireWorkspace();
  const data = await getBlogger(db, ws.id, id);
  return { title: `${data?.blogger.name ?? "Блогер"} · Collab Desk` };
}

export default function BloggerPage({ params }: PageProps<"/bloggers/[id]">) {
  return (
    <main className="space-y-4">
      <Link href="/bloggers" className="text-sm text-ink-2 hover:text-ink">← Усі блогери</Link>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[24px] bg-surface/60" />}>
        <Blogger params={params} />
      </Suspense>
    </main>
  );
}

async function Blogger({ params }: { params: PageProps<"/bloggers/[id]">["params"] }) {
  const { id } = await params;
  const { db, ws } = await requireWorkspace();
  const [data, avgCpm] = await Promise.all([getBlogger(db, ws.id, id), workspaceCpm(db, ws.id)]);
  if (!data) notFound();
  const { blogger: b, latestOk } = data;
  // template letters (AI + checks) up to "sent"; after that a ready stage script
  const script = stageScript(b.status, b.name);
  const pending = data.messages.find((m) => ["draft", "needs_review", "approved", "failed"].includes(m.status));
  const last = data.history[0];
  const undo = last?.fromStatus && last.toStatus === b.status && canChangeManually(last.fromStatus, last.toStatus) ? last.fromStatus : null;

  // one timeline: notes, letters and stage changes, newest first
  type Item = { at: Date; key: string; node: React.ReactNode };
  const items: Item[] = [
    ...data.contacts.map((c) => ({
      at: c.at, key: `c${c.id}`,
      node: (
        <div className="rounded-[18px] bg-lilac/70 p-3 text-lilac-ink">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold">{CHANNEL_LABEL[c.channel]}</span>
            <span>{fmtDate(c.at, true)}</span>
          </div>
          <p className="mt-1 text-sm">{c.summary}</p>
          {c.nextStep && <p className="mt-1.5 text-xs"><span className="font-semibold">Наступний крок:</span> {c.nextStep}</p>}
        </div>
      ),
    })),
    ...data.messages.filter((m) => m.sentAt).map((m) => ({
      at: m.sentAt!, key: `m${m.id}`,
      node: (
        <div className="rounded-[18px] bg-sky/70 p-3 text-sky-ink">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold">{KIND[m.kind]} надіслано</span>
            <span>{fmtDate(m.sentAt!, true)}</span>
          </div>
          <p className="mt-1 text-sm">{m.subject}{m.openedAt ? " · відкрито" : ""}</p>
        </div>
      ),
    })),
    ...data.history.filter((h) => h.fromStatus).map((h) => ({
      at: h.at, key: `h${h.id}`,
      node: (
        <div className="flex items-center justify-between gap-2 px-1 text-xs text-ink-2">
          <span>Етап: <span className="font-medium text-ink">{STATUS_LABEL[h.toStatus]}</span> · {ACTOR[h.actor]}</span>
          <span>{fmtDate(h.at, true)}</span>
        </div>
      ),
    })),
  ].sort((x, y) => y.at.getTime() - x.at.getTime());

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className="space-y-4">
        <IdBadge
          b={b}
          subscribers={latestOk?.subscribers ?? null}
          avgViews={latestOk?.avgViews ?? null}
          promo={data.deal?.promoCode ? { code: data.deal.promoCode, orders: data.deal.orders, revenue: data.deal.revenue } : null}
        />
        <Card title="Контакти">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-ink-2">Email</dt><dd className="[overflow-wrap:anywhere]">{b.email ? <>{b.email.split("@")[0]}@<wbr />{b.email.split("@").slice(1).join("@")}</> : "—"}</dd></div>
            {b.contactOther && <div><dt className="text-xs text-ink-2">Інший контакт</dt><dd>{b.contactOther}</dd></div>}
            {b.notes && <div><dt className="text-xs text-ink-2">Нотатки</dt><dd>{b.notes}</dd></div>}
          </dl>
        </Card>
        <Card title="Статистика">
          {latestOk ? (
            <>
              <dl className="grid grid-cols-3 gap-2 text-sm">
                <div><dt className="text-xs text-ink-2">Підписники</dt><dd className="font-semibold tabular-nums">{fmtCompact(latestOk.subscribers)}</dd></div>
                <div><dt className="text-xs text-ink-2">Перегляди</dt><dd className="font-semibold tabular-nums">{fmtCompact(latestOk.avgViews)}</dd></div>
                <div><dt className="text-xs text-ink-2">Постів/тиж.</dt><dd className="font-semibold tabular-nums">{latestOk.postsPerWeek ?? "—"}</dd></div>
              </dl>
              {latestOk.recentTitles?.length ? (
                <p className="mt-3 text-sm"><span className="text-xs text-ink-2">Нещодавні матеріали: </span>{latestOk.recentTitles.join(" · ")}</p>
              ) : null}
              <p className="mt-2 text-xs text-ink-2">Джерело: {SOURCE[latestOk.source]}, {fmtDate(latestOk.fetchedAt)}</p>
            </>
          ) : (
            <p className="text-sm text-ink-2">Цифр ще немає: введіть їх нижче.</p>
          )}
          <StatsControls bloggerId={b.id} platform={b.platform} isSynthetic={b.isSynthetic} />
        </Card>
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card title="Етап розмови" subtitle="Де ви зараз і що далі. Кнопки нижче: позначити, що сталося; помилку можна повернути">
            <StageTrack status={b.status} />
            <div className="mt-3">
              <StatusActions bloggerId={b.id} status={b.status} undo={undo} />
            </div>
          </Card>
            <Card title="Написати" subtitle="Іконка каналу: адреса чи профіль. 💬: готовий текст. ✓: позначка, що ви написали">
              <ChannelBar
                blogger={{ id: b.id, platform: b.platform, profileUrl: b.profileUrl, email: b.email, contactOther: b.contactOther }}
                message={pending ? { id: pending.id, subject: pending.subject, body: pending.body, status: pending.status, reasons: pending.reviewReasons } : null}
                script={script}
              />
              {script && <p className="mt-2 text-xs text-ink-2">Текст для цього етапу: {script.purpose}. ✓ запише контакт у журнал.</p>}
              {b.email && (b.status === "new" || b.status === "message_ready") && (
                <div className="mt-3 border-t border-line pt-3">
                  <GenerateButton bloggerId={b.id} hasDraft={data.messages.some((m) => m.status === "draft" || m.status === "needs_review")} />
                </div>
              )}
            </Card>
        </div>

        {(data.deal || ["replied", "agreed", "published"].includes(b.status)) && (
          <Card title="Угода й результат" subtitle="Скільки коштує інтеграція, чи оплачена, і що вона дала">
            <DealSummary deal={data.deal} avgCpm={avgCpm} />
            <DealForm bloggerId={b.id} deal={data.deal} />
          </Card>
        )}

        <Card title="Журнал спілкування" subtitle="Як у CRM: після кожного контакту коротко запишіть, що вирішили, і наступний крок">
          <ContactForm bloggerId={b.id} defaultChannel={b.email ? "email" : b.platform} />
          <ol className="mt-4 space-y-2">
            {items.map((i) => <li key={i.key}>{i.node}</li>)}
            {items.length === 0 && <li className="text-sm text-ink-2">Записів ще немає.</li>}
          </ol>
        </Card>

        <Card title={`Листи (${data.messages.length})`}>
          {data.messages.length === 0 ? (
            <p className="text-sm text-ink-2">Листів ще не було.</p>
          ) : (
            <ul className="space-y-2.5">
              {data.messages.map((m) => (
                <li key={m.id} className="rounded-[18px] border border-line p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{KIND[m.kind]} <span className="font-normal text-ink-2">· шаблон {m.variant}</span></span>
                    <span className="text-xs text-ink-2">
                      {MSG_STATUS[m.status]}
                      {m.sentAt && ` ${fmtDate(m.sentAt, true)}`}
                      {m.openedAt && " · відкрито"}
                      {m.clickedAt && " · клік"}
                    </span>
                  </div>
                  {m.reviewReasons.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-sm">
                      {m.reviewReasons.map((r, i) => (
                        <li key={i}><span aria-hidden className="mr-1 text-serious">▲</span><span className="font-medium">{CHECK_INFO[r.check].label}:</span> {r.message}</li>
                      ))}
                    </ul>
                  )}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm">{m.subject}</summary>
                    <p className="mt-2 whitespace-pre-line rounded-[14px] bg-surface-2 p-3 text-sm text-ink-2">{m.body}</p>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

/** Fee, payment and the result in numbers; cost per 1000 views is compared with the workspace average, sales give the payback. */
function DealSummary({ deal, avgCpm }: {
  deal: { fee: number | null; payment: keyof typeof PAYMENT_LABEL; views: number | null; integrationUrl: string | null; promoCode: string | null; orders: number | null; revenue: number | null } | null;
  avgCpm: number | null;
}) {
  if (!deal) return <p className="mb-3 text-sm text-ink-2">Угоди ще немає. Коли домовитеся, впишіть гонорар: промокод для блогера створиться сам. Після виходу додайте перегляди, а з магазину — замовлення й виручку за промокодом.</p>;
  const price = cpm(deal.fee, deal.views);
  const diff = price && avgCpm ? Math.round(((price - avgCpm) / avgCpm) * 100) : null;
  const tone = deal.payment === "paid" ? "bg-mint text-mint-ink" : deal.payment === "prepaid" ? "bg-cream text-cream-ink" : "bg-rose text-rose-ink";
  const r = romi(deal.fee, deal.revenue);
  const gain = profit(deal.fee, deal.revenue);
  const perOrder = costPerOrder(deal.fee, deal.orders);
  const box = "rounded-[16px] bg-surface-2 p-3";
  return (
    <div className="mb-4 space-y-2">
      <div className="grid grid-cols-2 gap-2 2xl:grid-cols-4">
        <div className={box}>
          <div className="text-xs text-ink-2">Гонорар</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{deal.fee ? `${fmtInt(deal.fee)} ₴` : "—"}</div>
        </div>
        <div className={box}>
          <div className="text-xs text-ink-2">Оплата</div>
          <span className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>{PAYMENT_LABEL[deal.payment]}</span>
        </div>
        <div className={box}>
          <div className="text-xs text-ink-2">Перегляди</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{deal.views ? fmtCompact(deal.views) : "—"}</div>
          {deal.integrationUrl && <a href={deal.integrationUrl} target="_blank" rel="noopener noreferrer" className="text-xs underline">інтеграція ↗</a>}
        </div>
        <div className="rounded-[16px] bg-sky p-3 text-sky-ink">
          <div className="text-xs">Ціна 1000 переглядів</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{price ? `${fmtInt(price)} ₴` : "—"}</div>
          {diff !== null && <div className="text-xs">{diff <= -5 ? `на ${-diff}% дешевше за середню` : diff >= 5 ? `на ${diff}% дорожче за середню` : "як у середньому"}</div>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 2xl:grid-cols-4">
        <div className={box}>
          <div className="text-xs text-ink-2">Промокод</div>
          <div className="mt-1 break-all font-mono text-sm font-semibold">{deal.promoCode ?? "—"}</div>
        </div>
        <div className={box}>
          <div className="text-xs text-ink-2">Замовлень за промокодом</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{deal.orders ?? "—"}</div>
          {perOrder !== null && <div className="text-xs text-ink-2">клієнт коштував {fmtInt(perOrder)} ₴</div>}
        </div>
        <div className={box}>
          <div className="text-xs text-ink-2">Виручка</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{deal.revenue !== null ? `${fmtInt(deal.revenue)} ₴` : "—"}</div>
          {gain !== null && <div className="text-xs text-ink-2">{gain >= 0 ? "прибуток" : "збиток"} {fmtInt(Math.abs(gain))} ₴</div>}
        </div>
        <div className={`rounded-[16px] p-3 ${r === null ? "bg-surface-2" : r >= 0 ? "bg-mint text-mint-ink" : "bg-rose text-rose-ink"}`}>
          <div className="text-xs">Окупність</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{r === null ? "—" : fmtRomi(r)}</div>
          <div className="text-xs">{r === null ? "з’явиться після продажів" : r >= 0 ? "інтеграція окупилась" : "не окупилась"}</div>
        </div>
      </div>
    </div>
  );
}
