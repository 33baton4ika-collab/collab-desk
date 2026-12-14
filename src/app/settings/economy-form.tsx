"use client";

import { useActionState } from "react";
import { saveEconomyAction } from "./actions";

const field = "w-full rounded-[14px] border border-line bg-surface px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-series-1";

/** The two inputs of the savings estimate. Everything else is calculated. */
export function EconomyForm({ hourlyRate, bloggersPerMonth }: { hourlyRate: number; bloggersPerMonth: number }) {
  const [state, action, pending] = useActionState(saveEconomyAction, { error: null, ok: 0 });
  return (
    <form action={action} className="space-y-2.5">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-ink-2">
          Вартість години маркетолога, грн
          <input name="hourlyRate" inputMode="numeric" defaultValue={hourlyRate} className={field} />
        </label>
        <label className="space-y-1 text-xs text-ink-2">
          Скільки блогерам пишете на місяць
          <input name="bloggersPerMonth" inputMode="numeric" defaultValue={bloggersPerMonth} className={field} />
        </label>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span role={state.error ? "alert" : "status"} className={`text-xs ${state.error ? "text-critical" : "text-ink-2"}`}>
          {state.error ?? (state.ok ? "Збережено: економію перераховано." : "Зарплата 40 000 грн на місяць ≈ 240 грн за годину.")}
        </span>
        <button disabled={pending} className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-surface disabled:opacity-50">
          {pending ? "Зберігаю…" : "Зберегти"}
        </button>
      </div>
    </form>
  );
}
