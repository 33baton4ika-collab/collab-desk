import { Suspense } from "react";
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

export default function QueuePage() {
  return (
    <main className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Листи на перевірку</h1>
        <p className="max-w-2xl text-sm text-ink-2">
          Сюди потрапляє кожен лист, який написав ШІ. Блогеру він піде тільки після того, як людина його прочитає й натисне «Схвалити».
          Перед цим програма сама перевіряє лист: чи те ім’я, чи та тема, чи немає заборонених слів і вигаданих фактів. Якщо щось не так,
          лист стоїть угорі з поясненням і не схвалюється кнопкою «Схвалити всі».
        </p>
      </header>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[24px] bg-surface/60" />}>
        <Queue />
      </Suspense>
    </main>
  );
}

async function Queue() {
  const { db, ws } = await requireWorkspace();
  const q = await getQueue(db, ws.id);
  const provider = providerFromEnv();
  // only say something when it changes what the user gets
  const aiMode = provider.usesAi ? "" : "ШІ не налаштовано: листи збираються з даних картки";

  return (
    <div className="space-y-8">
      <BulkActions drafts={q.drafts.length} aiMode={aiMode} />

      <section className="space-y-3">
        <h2 className="text-lg font-medium"><span aria-hidden className="mr-1 text-serious">▲</span>На ручній перевірці ({q.review.length})</h2>
        {q.review.length === 0 ? <p className="text-sm text-ink-2">Немає листів із зауваженнями.</p> : q.review.map((m) => <MessageCard key={m.id} m={m} />)}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Пройшли перевірку, чекають схвалення ({q.drafts.length})</h2>
        {q.drafts.length === 0 ? <p className="text-sm text-ink-2">Порожньо.</p> : q.drafts.map((m) => <MessageCard key={m.id} m={m} />)}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Схвалені, чекають відправки ({q.approved.length})</h2>
        <SendPanel approved={q.approved.length} isDemo={ws.kind !== "team"} emailConfigured={!!resendFromEnv()} />
        {q.approved.map((m) => <MessageCard key={m.id} m={m} />)}
      </section>

      {q.failed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-medium"><span aria-hidden className="mr-1 text-critical">●</span>Не надіслано ({q.failed.length})</h2>
          {q.failed.map((m) => <MessageCard key={m.id} m={m} />)}
        </section>
      )}
    </div>
  );
}
