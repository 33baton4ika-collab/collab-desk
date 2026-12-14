import { Suspense } from "react";
import { Card } from "@/components/card";
import { requireWorkspace } from "@/lib/current-workspace";
import { linkedChats } from "@/lib/telegram/bot";
import { TelegramConnect } from "./telegram-connect";
import { EconomyForm } from "./economy-form";
import { SAVINGS_DEFAULTS } from "@/lib/analytics/effect";

export const metadata = { title: "Налаштування · Collab Desk" };

export default function SettingsPage() {
  return (
    <main className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Налаштування</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[24px] bg-surface/60" />}>
        <Settings />
      </Suspense>
    </main>
  );
}

async function Settings() {
  const { db, ws } = await requireWorkspace();
  const chats = await linkedChats(db, ws.id);
  const s = ws.settings;
  return (
    <div className="space-y-4">
      <Card id="economy" title="Економіка" subtitle="З цих двох чисел рахується економія в годинах і гривнях на дашборді та у звіті">
        <EconomyForm hourlyRate={s.hourlyRate ?? SAVINGS_DEFAULTS.hourlyRate} bloggersPerMonth={s.bloggersPerMonth ?? SAVINGS_DEFAULTS.bloggersPerMonth} />
      </Card>
      <Card title="Telegram-бот">
        <TelegramConnect connected={chats.length} configured={!!process.env.TELEGRAM_BOT_TOKEN && !!process.env.TELEGRAM_BOT_USERNAME} />
      </Card>
      <Card title="Правила аутрічу">
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-ink-2">Нагадування, якщо немає відповіді</dt><dd>через {s.followupAfterDays} дн., не більше {s.maxFollowups}, далі «немає відповіді»</dd></div>
          <div><dt className="text-xs text-ink-2">Довжина першого листа</dt><dd>{s.minLength}–{s.maxLength} символів</dd></div>
          <div><dt className="text-xs text-ink-2">Часовий пояс</dt><dd>{s.timezone}</dd></div>
          <div><dt className="text-xs text-ink-2">Стоп-лист</dt><dd>{s.stoplist.length ? s.stoplist.map((x) => `«${x}»`).join(", ") : "порожній"}</dd></div>
        </dl>
      </Card>
    </div>
  );
}
