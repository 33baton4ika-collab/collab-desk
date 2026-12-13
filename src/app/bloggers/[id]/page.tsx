import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/card";
import { StatusBadge } from "@/components/status-badge";
import { requireWorkspace } from "@/lib/current-workspace";
import { PLATFORM_LABEL, fmtCompact, fmtDate } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/funnel/statuses";
import { getBlogger } from "@/lib/queries/bloggers";
import { ChannelBar } from "@/components/channel-bar";
import { GenerateButton } from "./generate-button";
import { StatsControls } from "./stats-controls";
import { StatusActions } from "./status-actions";

// generating a draft makes two AI calls
export const maxDuration = 60;

const KIND = { initial: "Перший лист", followup_1: "Нагадування 1", followup_2: "Нагадування 2" } as const;
const MSG_STATUS = { draft: "чекає схвалення", needs_review: "на ручній перевірці", approved: "схвалено", rejected: "відхилено", sent: "надіслано", failed: "помилка відправки" } as const;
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
  const data = await getBlogger(db, ws.id, id);
  if (!data) notFound();
  const { blogger: b, latestOk, lastFailed } = data;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{b.name}</h1>
          <p className="mt-1 text-sm text-ink-2">
            <a href={b.profileUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline-offset-2 hover:underline">@{b.handle}</a>
            {" · "}{PLATFORM_LABEL[b.platform]}{b.niche && ` · ${b.niche}`}
            {b.isSynthetic && <span className="ml-2 rounded border border-line px-1.5 py-0.5 text-xs">синтетичний</span>}
          </p>
        </div>
        <StatusBadge status={b.status} />
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Змінити статус">
          <StatusActions bloggerId={b.id} status={b.status} />
          {b.status === "published" && <p className="text-sm text-ink-2">Інтеграція вийшла, воронку завершено.</p>}
        </Card>
        {!["replied", "agreed", "published", "declined", "no_response"].includes(b.status) && (
          <Card title="Написати" subtitle="Натисніть на канал: текст згенерується й перевіриться, лишиться тільки надіслати">
            <ChannelBar
              blogger={{ id: b.id, platform: b.platform, profileUrl: b.profileUrl, email: b.email, contactOther: b.contactOther }}
              message={(() => {
                const p = data.messages.find((m) => ["draft", "needs_review", "approved", "failed"].includes(m.status));
                return p ? { id: p.id, subject: p.subject, body: p.body, status: p.status, reasons: p.reviewReasons } : null;
              })()}
            />
            {b.email && (b.status === "new" || b.status === "message_ready") && (
              <div className="mt-3 border-t border-line pt-3">
                <GenerateButton bloggerId={b.id} hasDraft={data.messages.some((m) => m.status === "draft" || m.status === "needs_review")} />
              </div>
            )}
          </Card>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Контакти">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-ink-2">Email</dt><dd className="break-all">{b.email ?? "—"}</dd></div>
            {b.contactOther && <div><dt className="text-xs text-ink-2">Інший контакт</dt><dd>{b.contactOther}</dd></div>}
            {b.notes && <div><dt className="text-xs text-ink-2">Нотатки</dt><dd>{b.notes}</dd></div>}
          </dl>
        </Card>

        <Card title="Статистика" className="lg:col-span-2">
          {lastFailed && (
            <p role="status" className="mb-3 text-sm">
              <span aria-hidden className="mr-1 text-critical">●</span>Останнє оновлення {fmtDate(lastFailed.fetchedAt)} не вдалося: {lastFailed.error}.
              {latestOk && " Нижче попередні дані."}
            </p>
          )}
          {latestOk ? (
            <>
              <dl className="grid grid-cols-3 gap-3">
                <div><dt className="text-xs text-ink-2">Підписники</dt><dd className="text-xl font-semibold tabular-nums">{fmtCompact(latestOk.subscribers)}</dd></div>
                <div><dt className="text-xs text-ink-2">Сер. перегляди</dt><dd className="text-xl font-semibold tabular-nums">{fmtCompact(latestOk.avgViews)}</dd></div>
                <div><dt className="text-xs text-ink-2">Постів на тиждень</dt><dd className="text-xl font-semibold tabular-nums">{latestOk.postsPerWeek ?? "—"}</dd></div>
              </dl>
              {latestOk.recentTitles?.length ? (
                <p className="mt-3 text-sm"><span className="text-xs text-ink-2">Нещодавні матеріали: </span>{latestOk.recentTitles.join(" · ")}</p>
              ) : null}
              <p className="mt-2 text-xs text-ink-2">Джерело: {SOURCE[latestOk.source]}, {fmtDate(latestOk.fetchedAt)}</p>
            </>
          ) : (
            !lastFailed && <p className="text-sm text-ink-2">Статистики ще немає.</p>
          )}
          <StatsControls bloggerId={b.id} platform={b.platform} isSynthetic={b.isSynthetic} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={`Листи (${data.messages.length})`} className="lg:col-span-2">
          {data.messages.length === 0 ? (
            <p className="text-sm text-ink-2">Листів ще не було.</p>
          ) : (
            <ul className="space-y-3">
              {data.messages.map((m) => (
                <li key={m.id} className="rounded-full border border-line p-3">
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
                      {m.reviewReasons.map((r, i) => <li key={i}><span aria-hidden className="mr-1 text-serious">▲</span>{r.message}</li>)}
                    </ul>
                  )}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm">{m.subject}</summary>
                    <p className="mt-2 whitespace-pre-line text-sm text-ink-2">{m.body}</p>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Історія">
          <ol className="space-y-2 border-l border-line pl-4 text-sm">
            {data.history.map((h) => (
              <li key={h.id} className="relative">
                <span aria-hidden className="absolute -left-[1.3rem] top-1.5 h-2 w-2 rounded-full bg-axis" />
                {STATUS_LABEL[h.toStatus]}
                <div className="text-xs text-ink-2">{fmtDate(h.at, true)} · {ACTOR[h.actor]}</div>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}
