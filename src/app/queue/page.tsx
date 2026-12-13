import Link from "next/link";
import { Suspense } from "react";
import { proposeFix } from "@/lib/messages/autofix";
import { providerFromEnv } from "@/lib/ai";
import { resendFromEnv } from "@/lib/email/sender";
import { requireWorkspace } from "@/lib/current-workspace";
import { getQueue } from "@/lib/queries/queue";
import { BulkActions } from "./bulk-actions";
import { MessageCard } from "./message-card";
import { SendPanel } from "./send-panel";

export const metadata = { title: "Листи на перевірку · Collab Desk" };
// generating 5 drafts makes up to 10 AI calls
export const maxDuration = 60;

export default function QueuePage({ searchParams }: PageProps<"/queue">) {
  return (
    <main className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Листи на перевірку</h1>
        <p className="max-w-2xl text-sm text-ink-2">
          Сюди потрапляє кожен лист, який написав ШІ. Блогеру він піде тільки після того, як людина натисне «Схвалити».
          Перед цим програма сама перевіряє лист: чи те ім’я, чи та тема, чи немає заборонених слів і вигаданих фактів. Якщо щось не так,
          вона сама виправляє лист і показує, що саме змінила: вам лишається тільки схвалити.
        </p>
      </header>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[24px] bg-surface/60" />}>
        <Queue searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const TABS = [
  { key: "review", label: "Знайдено помилки", short: "Помилки" },
  { key: "drafts", label: "Чекають схвалення", short: "Чекають" },
  { key: "approved", label: "Схвалені, чекають відправки", short: "Схвалені" },
  { key: "failed", label: "Не надіслано", short: "Не пішли" },
] as const;
type Tab = (typeof TABS)[number]["key"];

async function Queue({ searchParams }: { searchParams: PageProps<"/queue">["searchParams"] }) {
  const { db, ws } = await requireWorkspace();
  const [q, sp] = await Promise.all([getQueue(db, ws.id), searchParams]);
  const shown = TABS.find((t) => t.key === sp.show)?.key ?? null;
  const visible = (t: Tab) => shown === null || shown === t;
  const counts: Record<Tab, number> = { review: q.review.length, drafts: q.drafts.length, approved: q.approved.length, failed: q.failed.length };
  const fixes = new Map(
    q.review.map((m) => [
      m.id,
      proposeFix({
        subject: m.subject, body: m.body, reasons: m.reviewReasons, aiPart: m.aiPart,
        ctx: { blogger: { name: m.bloggerName, handle: m.handle, niche: m.niche }, settings: ws.settings, kind: m.kind },
      }),
    ]),
  );
  const provider = providerFromEnv();
  // only say something when it changes what the user gets
  const aiMode = provider.usesAi ? "" : "ШІ не налаштовано: листи збираються з даних картки";

  return (
    <div className="space-y-8">
      <nav aria-label="Категорії листів" className="sticky top-2 z-20 -mx-1 grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-page/80 p-1 backdrop-blur sm:top-3 sm:flex sm:flex-wrap sm:gap-2">
        <QueueTab href="/queue" active={shown === null} label="Усі" short="Усі" n={counts.review + counts.drafts + counts.approved + counts.failed} />
        {TABS.filter((t) => t.key !== "failed" || counts.failed > 0).map((t) => (
          <QueueTab key={t.key} href={`/queue?show=${t.key}`} active={shown === t.key} label={t.label} short={t.short} n={counts[t.key]} />
        ))}
      </nav>

      <BulkActions drafts={q.drafts.length} aiMode={aiMode} />

      {visible("review") && (
      <section id="review" className="scroll-mt-20 space-y-3">
        <h2 className="text-lg font-medium"><span aria-hidden className="mr-1 text-serious">▲</span>Знайдено помилки ({q.review.length})</h2>
        {q.review.length === 0 ? <p className="text-sm text-ink-2">Немає листів із зауваженнями.</p> : q.review.map((m) => <MessageCard key={m.id} m={m} fix={fixes.get(m.id) ?? null} />)}
      </section>
      )}

      {visible("drafts") && (
      <section id="drafts" className="scroll-mt-20 space-y-3">
        <h2 className="text-lg font-medium">Пройшли перевірку, чекають схвалення ({q.drafts.length})</h2>
        {q.drafts.length === 0 ? <p className="text-sm text-ink-2">Порожньо.</p> : q.drafts.map((m) => <MessageCard key={m.id} m={m} />)}
      </section>
      )}

      {visible("approved") && (
      <section id="approved" className="scroll-mt-20 space-y-3">
        <h2 className="text-lg font-medium">Схвалені, чекають відправки ({q.approved.length})</h2>
        <SendPanel approved={q.approved.length} isDemo={ws.kind !== "team"} emailConfigured={!!resendFromEnv()} />
        {q.approved.map((m) => <MessageCard key={m.id} m={m} />)}
      </section>
      )}

      {visible("failed") && q.failed.length > 0 && (
        <section id="failed" className="scroll-mt-20 space-y-3">
          <h2 className="text-lg font-medium"><span aria-hidden className="mr-1 text-critical">●</span>Не надіслано ({q.failed.length})</h2>
          {q.failed.map((m) => <MessageCard key={m.id} m={m} />)}
        </section>
      )}
    </div>
  );
}

function QueueTab({ href, active, label, short, n }: { href: string; active: boolean; label: string; short: string; n: number }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      aria-label={`${label}: ${n}`}
      className={`whitespace-nowrap rounded-full px-1.5 py-1.5 text-center text-xs sm:px-3.5 sm:text-sm ${active ? "bg-ink font-medium text-surface" : "bg-surface text-ink hover:bg-surface-2"}`}
    >
      <span className="sm:hidden">{short}</span>
      <span className="hidden sm:inline">{label}</span> <span className={active ? "opacity-70" : "text-ink-2"}>{n}</span>
    </Link>
  );
}
