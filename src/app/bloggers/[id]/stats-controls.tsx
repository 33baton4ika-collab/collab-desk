"use client";

import { useActionState } from "react";
import { manualStatsAction, refreshStatsAction, type StatsActionState } from "./actions";

const idle: StatsActionState = { error: null, info: null };
const input = "w-28 rounded-full border border-line bg-surface px-2 py-1 text-sm";

function Msg({ s }: { s: StatsActionState }) {
  if (s.error) return <p role="alert" className="text-sm text-critical">{s.error}</p>;
  if (s.info) return <p role="status" className="text-sm text-ink-2">{s.info}</p>;
  return null;
}

export function StatsControls({ bloggerId, platform, isSynthetic }: { bloggerId: string; platform: string; isSynthetic: boolean }) {
  const [refreshState, refresh, refreshing] = useActionState(refreshStatsAction, idle);
  const [manualState, manual, saving] = useActionState(manualStatsAction, idle);
  const automatic = platform === "youtube" || platform === "telegram";
  const form = (
    <form action={manual} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="bloggerId" value={bloggerId} />
      <label className="text-xs text-ink-2">Підписники<input name="subscribers" aria-label="Підписники" inputMode="numeric" required className={`${input} mt-0.5 block`} /></label>
      <label className="text-xs text-ink-2">Сер. перегляди<input name="avgViews" aria-label="Середні перегляди" inputMode="numeric" className={`${input} mt-0.5 block`} /></label>
      <label className="text-xs text-ink-2">Постів/тиждень<input name="postsPerWeek" aria-label="Постів на тиждень" inputMode="decimal" className={`${input} mt-0.5 block`} /></label>
      <button disabled={saving} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-50">Зберегти</button>
    </form>
  );
  return (
    <div className="mt-4 space-y-3 border-t border-line pt-3">
      {automatic && (
        <div className="space-y-1">
          <form action={refresh}>
            <input type="hidden" name="bloggerId" value={bloggerId} />
            <button disabled={refreshing || isSynthetic} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-40">
              {refreshing ? "Оновлюю…" : platform === "youtube" ? "Оновити з YouTube API" : "Оновити з t.me"}
            </button>
          </form>
          {isSynthetic && <p className="text-xs text-ink-2">Синтетичний профіль: такого каналу не існує. Імпортуйте справжній канал, щоб спробувати оновлення.</p>}
          <Msg s={refreshState} />
        </div>
      )}
      {automatic ? (
        <details>
          <summary className="cursor-pointer text-xs text-ink-2">Ввести цифри вручну</summary>
          <div className="mt-2 space-y-1">{form}<Msg s={manualState} /></div>
        </details>
      ) : (
        <div className="space-y-1">
          <p className="text-xs text-ink-2">Instagram і TikTok не збираємо автоматично: правила платформ забороняють скрейпінг. Введіть цифри з профілю.</p>
          {form}
          <Msg s={manualState} />
        </div>
      )}
    </div>
  );
}
