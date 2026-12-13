import { Bell, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Avatar, Card, Chip, Delta, Stat } from "@/components/card";
import { ChannelBar } from "@/components/channel-bar";
import { Pipeline } from "@/components/pipeline";
import { requireWorkspace } from "@/lib/current-workspace";
import { STATUS_LABEL } from "@/lib/funnel/statuses";
import { PLATFORM_LABEL, fmtDate, fmtInt, fmtPct } from "@/lib/format";
import { getDashboard } from "@/lib/queries/dashboard";
import { nicheLabel } from "@/lib/messages/render";
import { zonedParts } from "@/lib/time";
import { FollowupButton } from "./followup-button";

export const metadata = { title: "Дашборд · Collab Desk" };
// preparing follow-ups makes AI calls
export const maxDuration = 60;

const ACTOR = { user: "вручну", system: "автоматично", webhook: "вебхук", bot: "бот" } as const;
const CHECK_LABEL = {
  name_match: "чуже ім’я", niche_match: "не та ніша", placeholders: "плейсхолдер", length: "довжина", stoplist: "стоп-слова", ai_factcheck: "вигаданий факт",
} as const;

export default function DashboardPage() {
  return (
    <main>
      <h1 className="sr-only">Дашборд</h1>
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-busy className="grid animate-pulse gap-3">
      <div className="h-14 rounded-[22px] bg-surface/60" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-7">{Array.from({ length: 7 }, (_, i) => <div key={i} className="h-28 rounded-[22px] bg-surface/60" />)}</div>
      <div className="h-72 rounded-[26px] bg-surface/60" />
    </div>
  );
}

function greeting(tz: string) {
  const h = zonedParts(new Date(), tz).hour;
  return h < 5 ? "Доброї ночі" : h < 12 ? "Доброго ранку" : h < 18 ? "Доброго дня" : "Доброго вечора";
}

async function Dashboard() {
  const { db, ws } = await requireWorkspace();
  const d = await getDashboard(db, ws.id, new Date(), ws.settings.timezone);
  const waiting = d.queue.drafts + d.queue.needsReview;

  return (
    <div className="space-y-3 md:space-y-4">
      {/* header */}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <div className="mr-auto">
          <p className="text-2xl font-semibold tracking-tight md:text-[1.9rem]">{greeting(ws.settings.timezone)}, Аня</p>
          <p className="text-sm text-ink-2">{fmtDate(new Date())} · ось що сьогодні з аутрічем</p>
        </div>
        <form action="/bloggers" className="card-shadow flex h-11 w-full items-center gap-2 rounded-full bg-surface px-4 sm:w-64">
          <Search aria-hidden size={16} className="text-ink-2" />
          <input name="q" type="search" placeholder="Пошук блогера" aria-label="Пошук блогера" className="w-full bg-transparent text-sm outline-none placeholder:text-ink-2" />
        </form>
        <Link href="/queue" aria-label={`Черга схвалення: ${waiting}`} className="card-shadow relative grid size-11 place-items-center rounded-full bg-surface">
          <Bell aria-hidden size={18} />
          {d.queue.needsReview > 0 && <span aria-hidden className="absolute right-3 top-3 size-2 rounded-full bg-critical" />}
        </Link>
        <Link href="/queue" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-sm font-medium text-surface">
          <ChevronRight aria-hidden size={16} /> Черга схвалення
        </Link>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7">
        <Stat label="Блогерів у базі" value={fmtInt(d.kpi.total)} />
        <Stat label="Надіслано за тиждень" value={d.week.cur.sent} sub={<Delta now={d.week.cur.sent} prev={d.week.prev.sent} />} />
        <Stat label="Відповіли за тиждень" value={d.week.cur.replied} sub={<Delta now={d.week.cur.replied} prev={d.week.prev.replied} />} />
        <Stat label="Домовились за тиждень" value={d.week.cur.agreed} sub={<Delta now={d.week.cur.agreed} prev={d.week.prev.agreed} />} />
        <Stat label="Чекають схвалення" value={waiting} sub={<span className="text-xs text-ink-2">{d.queue.needsReview} з зауваж.</span>} />
        <Stat label="Нагадувань сьогодні" value={d.followups.length} />
        <Stat accent label="Частка відповідей" value={fmtPct(d.kpi.replyRate)} sub={<span className="text-xs">{fmtInt(d.kpi.replied)} з {fmtInt(d.kpi.contacted)}</span>} />
      </div>

      {/* pipeline */}
      <Card title="Воронка аутрічу" subtitle="Від нового блогера до інтеграції · уся база">
        <Pipeline funnel={d.funnel} />
      </Card>

      {/* bottom row */}
      <div className="grid gap-3 md:gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <Card title="Кому пора нагадати" subtitle="Натисніть на канал — нагадування згенерується, лишиться надіслати" action={<Link href="/bloggers?status=sent" className="inline-flex items-center text-xs text-ink-2 hover:text-ink">Усі <ChevronRight aria-hidden size={14} /></Link>}>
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

        <Card
          title="Листи на ручній перевірці"
          subtitle="Перевірки знайшли проблему й зупинили відправку"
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
                    <Link href="/queue" className="rounded-full bg-surface px-3 py-1.5 text-xs font-medium">Перевірити</Link>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.reasons.slice(0, 2).map((r, i) => (
                      <Chip key={i} tone="accent">⚑ {CHECK_LABEL[r.check]}</Chip>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-3 md:space-y-4 lg:col-span-2 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 2xl:col-span-1 2xl:block 2xl:space-y-4">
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
    </div>
  );
}
