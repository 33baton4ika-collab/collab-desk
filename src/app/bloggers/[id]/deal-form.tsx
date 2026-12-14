"use client";

import { useActionState } from "react";
import type { PaymentStatus } from "@/db/schema";
import { saveDealAction } from "./actions";

const field = "w-full rounded-[14px] border border-line bg-surface px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-series-1";
const LABEL: Record<PaymentStatus, string> = { unpaid: "Не оплачено", prepaid: "Передоплата", paid: "Оплачено" };

export type DealValues = {
  fee: number | null; payment: PaymentStatus; integrationUrl: string | null; views: number | null; publishedOn: string | null; note: string | null;
  promoCode: string | null; orders: number | null; revenue: number | null;
};

/** The money side of a collaboration, in one small form. Cost per 1000 views is calculated on the page. */
export function DealForm({ bloggerId, deal }: { bloggerId: string; deal: DealValues | null }) {
  const [state, action, pending] = useActionState(saveDealAction, { error: null, ok: 0 });
  return (
    <form action={action} className="space-y-2.5">
      <input type="hidden" name="bloggerId" value={bloggerId} />
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-xs text-ink-2">
          Гонорар, грн
          <input name="fee" inputMode="numeric" defaultValue={deal?.fee ?? ""} placeholder="12000" className={field} />
        </label>
        <label className="space-y-1 text-xs text-ink-2">
          Оплата
          <select name="payment" defaultValue={deal?.payment ?? "unpaid"} className={field}>
            {Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs text-ink-2">
          Перегляди інтеграції
          <input name="views" inputMode="numeric" defaultValue={deal?.views ?? ""} placeholder="після виходу" className={field} />
        </label>
        <label className="space-y-1 text-xs text-ink-2">
          Дата виходу
          <input name="publishedOn" type="date" defaultValue={deal?.publishedOn ?? ""} className={field} />
        </label>
        <label className="col-span-2 space-y-1 text-xs text-ink-2 sm:col-span-1">
          Промокод блогера
          <input name="promoCode" defaultValue={deal?.promoCode ?? ""} placeholder="створиться сам" className={`${field} font-mono uppercase`} />
        </label>
        <label className="space-y-1 text-xs text-ink-2">
          Замовлень за промокодом
          <input name="orders" inputMode="numeric" defaultValue={deal?.orders ?? ""} placeholder="зі звіту магазину" className={field} />
        </label>
        <label className="space-y-1 text-xs text-ink-2">
          Виручка за промокодом, грн
          <input name="revenue" inputMode="numeric" defaultValue={deal?.revenue ?? ""} placeholder="48000" className={field} />
        </label>
        <label className="col-span-2 space-y-1 text-xs text-ink-2">
          Посилання на інтеграцію
          <input name="integrationUrl" inputMode="url" defaultValue={deal?.integrationUrl ?? ""} placeholder="https://…" className={field} />
        </label>
        <label className="col-span-2 space-y-1 text-xs text-ink-2">
          Нотатка
          <input name="note" maxLength={500} defaultValue={deal?.note ?? ""} placeholder="умови, формат, дедлайни" className={field} />
        </label>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span role={state.error ? "alert" : "status"} className={`text-xs ${state.error ? "text-critical" : "text-ink-2"}`}>
          {state.error ?? (state.ok ? "Збережено." : "")}
        </span>
        <button disabled={pending} className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-surface disabled:opacity-50">
          {pending ? "Зберігаю…" : "Зберегти"}
        </button>
      </div>
    </form>
  );
}
