import { ChevronRight } from "lucide-react";
import type { Funnel } from "@/lib/funnel/compute";
import { fmtInt, fmtPct } from "@/lib/format";
import { Chip } from "./card";

/**
 * Funnel as stage cards (one card per stage). Bar height = share of the base that reached the stage,
 * drawn with a hatch texture (colour-blind and print safe); the final stage is the highlighted one.
 * Every card is focusable with a full-sentence label; a table view is below.
 */
export function Pipeline({ funnel }: { funnel: Funnel }) {
  const max = Math.max(1, ...funnel.stages.map((s) => s.reached));
  const last = funnel.stages.length - 1;
  return (
    <div className="space-y-3">
      <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {funnel.stages.map((s, i) => {
          const share = s.reached / max;
          const label =
            `${s.label}: дійшли ${fmtInt(s.reached)} з ${fmtInt(funnel.total)}` +
            (s.conversion !== null ? `, конверсія з попереднього етапу ${fmtPct(s.conversion)}` : "") +
            `. Зараз на цьому етапі: ${fmtInt(s.current)}.` +
            (s.status === "opened" ? " Відкриття відстежуються неточно." : "");
          const isLast = i === last;
          return (
            <li key={s.status} tabIndex={0} aria-label={label} title={label}
              className="flex flex-col gap-3 rounded-[22px] bg-surface-2 p-3 outline-none focus-visible:ring-2 focus-visible:ring-ink">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <Chip tone={i === 0 ? "accent" : isLast ? "dark" : "dot"}>
                  {s.label}{s.status === "opened" ? " *" : ""}
                </Chip>
                {s.conversion !== null && (
                  <span className="inline-flex items-center text-xs tabular-nums text-ink-2">
                    {fmtPct(s.conversion)}
                    <ChevronRight aria-hidden size={12} />
                  </span>
                )}
              </div>
              <div className="relative h-14 sm:h-20">
                {isLast ? (
                  <div className="absolute inset-x-0 bottom-0 rounded-full bg-accent" style={{ height: `${Math.max(share * 100, 10)}%`, maxHeight: "0.9rem" }} />
                ) : (
                  <div className="hatch absolute inset-x-0 bottom-0 rounded-[14px] border border-axis/60" style={{ height: `${Math.max(share * 100, 6)}%` }} />
                )}
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-[1.9rem] font-semibold leading-none tracking-tight tabular-nums">{fmtInt(s.reached)}</span>
                <span className="text-xs text-ink-2">{isLast ? "інтеграцій" : "блогерів"}</span>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-xs text-ink-2">
        <span>% — конверсія з попереднього етапу</span>
        {funnel.exits.map((e) => (
          <span key={e.status}>{e.label}: <span className="tabular-nums text-ink">{fmtInt(e.current)}</span></span>
        ))}
        <span>* відкриття — орієнтовна метрика</span>
        <details className="basis-full sm:ml-auto sm:basis-auto">
          <summary className="cursor-pointer">Таблицею</summary>
          <table className="mt-2 w-full min-w-72 text-left tabular-nums">
            <thead><tr><th className="font-normal">Етап</th><th className="text-right font-normal">Дійшли</th><th className="text-right font-normal">Конверсія</th><th className="text-right font-normal">Зараз</th></tr></thead>
            <tbody className="text-ink">
              {funnel.stages.map((s) => (
                <tr key={s.status} className="border-t border-line"><td className="py-1">{s.label}</td><td className="text-right">{fmtInt(s.reached)}</td><td className="text-right">{fmtPct(s.conversion)}</td><td className="text-right">{fmtInt(s.current)}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    </div>
  );
}
