import { Clock3 } from "lucide-react";
import Link from "next/link";
import type { savings } from "@/lib/analytics/effect";
import { fmtInt, plural } from "@/lib/format";

type S = ReturnType<typeof savings>;
const uah = (n: number) => `${fmtInt(n)} ₴`;
const hrs = (n: number) => `${fmtInt(n)} ${plural(n, ["година", "години", "годин"])}`;

/** The business case in one card: hours and money saved per month and per year, with the inputs it rests on. */
export function SavingsBanner({ s }: { s: S }) {
  return (
    <section aria-label="Економія" className="relative overflow-hidden rounded-[26px] bg-ink p-5 text-surface md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide opacity-70">
            <Clock3 aria-hidden size={14} /> Економія з Collab Desk
          </p>
          <p className="mt-2 text-2xl font-semibold leading-tight tracking-tight md:text-[2rem]">
            −{hrs(s.month.savedHours)} і {uah(s.month.savedMoney)} на місяць
          </p>
          <p className="mt-1 text-sm opacity-80">
            {uah(s.year.savedMoney)} і {hrs(s.year.savedHours)} на рік · це ≈ {s.workDaysSaved} {plural(s.workDaysSaved, ["робочий день", "робочі дні", "робочих днів"])} щомісяця
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-[16px] bg-white/10 px-3 py-2">
            <dt className="text-xs opacity-70">Було, вручну</dt>
            <dd className="font-semibold tabular-nums">{hrs(s.month.manualHours)}</dd>
            <dd className="text-xs tabular-nums opacity-70">{uah(s.month.manualMoney)} / міс</dd>
          </div>
          <div className="rounded-[16px] bg-white/10 px-3 py-2">
            <dt className="text-xs opacity-70">Стало</dt>
            <dd className="font-semibold tabular-nums">{hrs(s.month.toolHours)}</dd>
            <dd className="text-xs tabular-nums opacity-70">{uah(s.month.toolMoney)} / міс</dd>
          </div>
        </dl>
      </div>
      <p className="mt-4 text-xs opacity-70">
        Розрахунок на {fmtInt(s.volume)} {plural(s.volume, ["блогера", "блогерів", "блогерів"])} на місяць і {uah(s.rate)} за годину маркетолога ·{" "}
        <Link href="/settings#economy" className="underline underline-offset-2">змінити</Link> ·{" "}
        <Link href="/analytics#savings" className="underline underline-offset-2">з чого складається</Link>
      </p>
    </section>
  );
}
