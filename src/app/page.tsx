import { BookOpen, CheckCheck, ChevronRight, Handshake, MessageCircleReply, Search, Sparkles, Video } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Avatar, Card, Chip, Delta, Stat, Tile, Trend } from "@/components/card";
import { ChannelBar } from "@/components/channel-bar";
import { Notifications, type Notice } from "@/components/notifications";
import { CHECK_INFO } from "@/lib/messages/check-info";
import { Pipeline } from "@/components/pipeline";
import { requireWorkspace } from "@/lib/current-workspace";
import { STATUS_LABEL } from "@/lib/funnel/statuses";
import { PLATFORM_LABEL, fmtDate, fmtInt, fmtPct } from "@/lib/format";
import { getDashboard } from "@/lib/queries/dashboard";
import { nicheLabel } from "@/lib/messages/render";
import { FollowupButton } from "./followup-button";
import { SavingsBanner } from "@/components/savings-banner";
import { savings } from "@/lib/analytics/effect";

export const metadata = { title: "Дашборд · Collab Desk" };
// preparing follow-ups makes AI calls
export const maxDuration = 60;

const ACTOR = { user: "вручну", system: "автоматично", webhook: "вебхук", bot: "бот" } as const;

export default function DashboardPage() {
  return (
    <main>
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-busy className="grid grid-cols-1 animate-pulse gap-3">
      <div className="h-14 rounded-[22px] bg-surface/60" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="h-28 rounded-[22px] bg-surface/60" />)}</div>
      <div className="h-72 rounded-[26px] bg-surface/60" />
    </div>
  );
}

type Dash = Awaited<ReturnType<typeof getDashboard>>;

/** What the bell lists: things that wait for a person, newest replies, broken stats. */
function notices(d: Dash): Notice[] {
  const out: Notice[] = [];
  if (d.queue.needsReview) out.push({ tone: "alert", href: "/queue", text: `${d.queue.needsReview} ${plural(d.queue.needsReview, "лист має", "листи мають", "листів мають")} зауваження перевірок`, sub: "Виправте або відхиліть перед відправкою" });
  if (d.queue.drafts) out.push({ tone: "info", href: "/queue", text: `${d.queue.drafts} ${plural(d.queue.drafts, "лист чекає", "листи чекають", "листів чекають")} схвалення`, sub: "Перевірки пройдено, потрібне ваше «Схвалити»" });
  if (d.followups.length) out.push({ tone: "info", href: "/#followups", text: `${d.followups.length} ${plural(d.followups.length, "блогеру", "блогерам", "блогерам")} пора нагадати`, sub: "Не відповіли 5 днів після листа" });
  for (const r of d.recent.filter((x) => x.toStatus === "replied").slice(0, 3)) out.push({ tone: "info", href: `/bloggers/${r.bloggerId}`, text: `${r.name} відповідає`, sub: fmtDate(r.at, true) });
  for (const f of d.failedStats.slice(0, 2)) out.push({ tone: "alert", href: `/bloggers/${f.bloggerId}`, text: `Не оновилась статистика: ${f.name}` });
  return out;
}

async function Dashboard() {
  const { db, ws } = await requireWorkspace();
  const d = await getDashboard(db, ws.id, new Date(), ws.settings.timezone);
  const waiting = d.queue.drafts + d.queue.needsReview;

  return (
    <div className="space-y-3 md:space-y-4">
      {/* header */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold tracking-tight md:text-[2rem]">Аутріч до блогерів</h1>
          <p className="text-sm text-ink-2">
            {fmtDate(new Date())} · демо: блогери вигадані, листи нікому не надсилаються ·{" "}
            <Link href="/guide" className="font-medium text-ink underline underline-offset-2">як це працює</Link>
          </p>
        </div>
        <form action="/bloggers" className="flex h-11 w-full items-center gap-2 rounded-full bg-surface px-4 sm:w-64">
          <Search aria-hidden size={16} className="text-ink-2" />
          <input name="q" type="search" placeholder="Пошук блогера" aria-label="Пошук блогера" className="w-full bg-transparent text-sm outline-none placeholder:text-ink-2" />
        </form>
        <Notifications items={notices(d)} />
        <Link href="/guide" className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-4 text-sm font-medium text-surface">
          <BookOpen aria-hidden size={16} /> Інструкція
        </Link>
      </div>

      <SavingsBanner s={savings(ws.settings)} />

      {/* headline: trend card + pastel tiles */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]">
        <div className="col-span-2 flex flex-col justify-between rounded-[22px] bg-sky p-4 text-sky-ink lg:col-span-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[1.75rem] font-semibold leading-none tracking-tight tabular-nums">{fmtPct(d.kpi.replyRate)}</div>
              <div className="mt-1.5 text-xs">частка відповідей · {fmtInt(d.kpi.replied)} з {fmtInt(d.kpi.contacted)}</div>
            </div>
            <Link href="/analytics" className="frost rounded-full px-3 py-1 text-xs font-medium text-[#0c2d55] dark:text-sky-ink dark:bg-white/10">Хто відповідає</Link>
          </div>
          <div className="mt-2">
            <Trend values={d.repliesByWeek} labels={d.repliesByWeek.map((_, i, a) => (i === a.length - 1 ? "цей тиждень" : `${a.length - 1 - i} тиж. тому`))} describe="Відповіді за тижнями" />
            <div className="mt-1 text-[11px] opacity-75">відповіді за тижнями · 8 тижнів</div>
          </div>
        </div>
        <Tile tone="lilac" label="відповіли" value={fmtInt(d.kpi.replied)} icon={<MessageCircleReply size={17} strokeWidth={1.8} />} note={<WeekNote now={d.week.cur.replied} prev={d.week.prev.replied} />} />
        <Tile tone="mint" label="домовились" value={fmtInt(d.kpi.agreed)} icon={<Handshake size={17} strokeWidth={1.8} />} note={<WeekNote now={d.week.cur.agreed} prev={d.week.prev.agreed} />} />
        <Tile tone="cream" label="інтеграцій вийшло" value={fmtInt(d.published)} icon={<Video size={17} strokeWidth={1.8} />} note={d.kpi.agreed ? `${fmtPct(d.published / d.kpi.agreed)} з домовлених` : undefined} className="col-span-2 sm:col-span-1" />
      </div>

      {/* secondary numbers */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Блогерів у базі" value={fmtInt(d.kpi.total)} />
        <Stat label="Надіслано за тиждень" value={d.week.cur.sent} sub={<Delta now={d.week.cur.sent} prev={d.week.prev.sent} />} />
        <Stat label="Чекають схвалення" value={waiting} sub={<span className="text-xs text-ink-2">{d.queue.needsReview} з зауваж.</span>} />
        <Stat label="Нагадувань сьогодні" value={d.followups.length} />
      </div>

      {/* pipeline */}
      <Card title="Воронка аутрічу" subtitle="Від нового блогера до інтеграції · уся база">
        <Pipeline funnel={d.funnel} />
      </Card>

      {/* bottom row */}
      <div className="grid grid-cols-1 gap-3 md:gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card id="followups" title="Кому пора нагадати" subtitle="Натисніть на канал — нагадування згенерується, лишиться надіслати" action={<Link href="/bloggers?status=sent" className="inline-flex items-center text-xs text-ink-2 hover:text-ink">Усі <ChevronRight aria-hidden size={14} /></Link>}>
          {d.followups.length === 0 ? (
            <p className="text-sm text-ink-2">На сьогодні нагадувань немає.</p>
          ) : (
            <ul className="divide-y divide-line">
              {d.followups.slice(0, 5).map((f) => (
                <li key={f.id} className="space-y-2 py-2.5">
                  <div className="flex items-center gap-3">
                    <Avatar name={f.name} />
                    <Link href={`/bloggers/${f.bloggerId}`} className="min-w-0 flex-1 hover:underline">
                      <span className="block truncate text-sm font-medium">{f.name}</span>
                      <span className="block truncate text-xs text-ink-2">@{f.handle} · {PLATFORM_LABEL[f.platform]}</span>
                    </Link>
                    <Chip tone="dot" className="shrink-0">{f.step} з 2</Chip>
                  </div>
                  <div className="pl-[3.25rem]">
                    <ChannelBar compact blogger={{ id: f.bloggerId, platform: f.platform, profileUrl: f.profileUrl, email: f.email, contactOther: f.contactOther }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {d.followups.length > 0 && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-[18px] bg-surface-2 p-3">
              <span className="text-xs text-ink-2">ШІ напише чернетки, ви схвалите</span>
              <FollowupButton count={d.followups.length} />
            </div>
          )}
        </Card>

        <div className="space-y-3 md:space-y-4">
          <Link href="/queue" className="group relative block overflow-hidden rounded-[26px] bg-ink p-5 text-surface">
            <svg aria-hidden className="absolute -bottom-4 -right-6 opacity-30" width="170" height="120" viewBox="0 0 170 120"><rect x="30" y="14" width="120" height="90" rx="14" fill="none" stroke="currentColor" /><rect x="50" y="30" width="120" height="90" rx="14" fill="none" stroke="currentColor" /></svg>
            <div className="relative">
              <Sparkles aria-hidden size={18} className="mb-3 opacity-80" />
              <p className="text-xl font-semibold leading-snug tracking-tight">
                {waiting > 0 ? <>{waiting} {plural(waiting, "лист", "листи", "листів")}{" "}<span className="rounded-full border border-current px-2.5 py-0.5">чекають</span> перевірки</> : <>Усі листи <span className="rounded-full border border-current px-2.5 py-0.5">перевірені</span></>}
              </p>
              <p className="mt-2 max-w-64 text-xs opacity-70">
                {d.queue.needsReview > 0 ? `ШІ написав листи, програма їх перевірила. У ${d.queue.needsReview} знайшлися зауваження. Жоден лист не піде блогеру без вашого «Схвалити».` : "Жоден лист не піде блогеру без вашого «Схвалити»."}
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-sky px-4 py-2 text-sm font-medium text-sky-ink transition-transform group-hover:translate-x-0.5 dark:bg-surface dark:text-ink">
                <CheckCheck aria-hidden size={16} /> Перевірити листи
              </span>
            </div>
          </Link>
        <Card
          title="Знайдено помилки"
          subtitle="Програма зупинила ці листи, виправила й чекає вашого «Схвалити»"
          action={d.queue.needsReview > 0 ? <Chip tone="accent">{d.queue.needsReview} чекають</Chip> : undefined}
        >
          {d.review.length === 0 ? (
            <p className="text-sm text-ink-2">Усі листи пройшли перевірки.</p>
          ) : (
            <ul className="space-y-2.5">
              {d.review.map((m) => (
                <li key={m.id} className="rounded-[20px] bg-surface-2 p-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={m.name} className="bg-surface" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{m.name} <span className="font-normal text-ink-2">· {nicheLabel(m.niche) || PLATFORM_LABEL[m.platform]}</span></div>
                      <div className="truncate text-xs text-ink-2">«{m.reasons[0]?.message ?? "потрібна перевірка"}»</div>
                    </div>
                    <Link href="/queue?show=review" className="rounded-full bg-surface px-3 py-1.5 text-xs font-medium">Подивитися</Link>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.reasons.slice(0, 2).map((r, i) => (
                      <Chip key={i} tone="accent"><span title={CHECK_INFO[r.check].explain}>⚑ {CHECK_INFO[r.check].label}</span></Chip>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 md:gap-4 lg:grid-cols-2">
          <Card
            title="Статистика не оновилась"
            action={<Chip tone={d.failedStats.length ? "dark" : "plain"}>{d.failedStats.length}</Chip>}
          >
            {d.failedStats.length === 0 ? (
              <p className="text-sm text-ink-2">Усе оновлено.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {d.failedStats.slice(0, 3).map((f) => (
                  <li key={f.bloggerId} className="flex items-start justify-between gap-2">
                    <Link href={`/bloggers/${f.bloggerId}`} className="hover:underline">{f.name}</Link>
                    <span className="text-right text-xs text-critical">{f.error?.includes("YouTube") ? "YouTube API" : "t.me/s"}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Останні зміни" action={<span className="text-xs text-ink-2">14 днів</span>}>
            {d.recent.length === 0 ? (
              <p className="text-sm text-ink-2">Змін ще не було.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {d.recent.slice(0, 5).map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">
                      <Link href={`/bloggers/${r.bloggerId}`} className="hover:underline">{r.name}</Link>
                      <span className="text-ink-2"> → {STATUS_LABEL[r.toStatus]}</span>
                    </span>
                    <span className="shrink-0 text-xs text-ink-2">{fmtDate(r.at)} · {ACTOR[r.actor]}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
      </div>
    </div>
  );
}

function WeekNote({ now, prev }: { now: number; prev: number }) {
  return <span title={`За тиждень: ${now}, попередній: ${prev}`}>+{now} за тиждень</span>;
}

function plural(n: number, one: string, few: string, many: string) {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
}
