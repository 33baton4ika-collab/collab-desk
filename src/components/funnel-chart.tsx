import type { Funnel } from "@/lib/funnel/compute";
import { fmtInt, fmtPct } from "@/lib/format";

/**
 * Single-series horizontal bars (one hue, slot 1), values and conversions as direct labels in text ink.
 * Each row is focusable and shows a tooltip on hover/focus; a table view is available below.
 */
export function FunnelChart({ funnel }: { funnel: Funnel }) {
  const max = Math.max(1, ...funnel.stages.map((s) => s.reached));
  return (
    <figure className="space-y-3">
      <ol className="space-y-1.5">
        {funnel.stages.map((s) => {
          const tip =
            `${s.label}: дійшли ${fmtInt(s.reached)} з ${fmtInt(funnel.total)}` +
            (s.conversion !== null ? `, конверсія з попереднього етапу ${fmtPct(s.conversion)}` : "") +
            `. Зараз на цьому етапі: ${fmtInt(s.current)}.` +
            (s.status === "opened" ? " Відкриття відстежуються неточно (Apple Mail та інші поштові клієнти відкривають листи самі)." : "");
          return (
            <li key={s.status} tabIndex={0} aria-label={tip} className="group relative grid grid-cols-[6.5rem_1fr_5.5rem] sm:grid-cols-[8.5rem_1fr_6.5rem] items-center gap-3 rounded outline-none focus-visible:ring-2 focus-visible:ring-series-1">
              <span className="truncate text-sm">
                {s.label}
                {s.status === "opened" && <span className="text-ink-2" title="орієнтовно"> *</span>}
              </span>
              <span className="relative h-6">
                <span className="absolute inset-y-0 left-0 rounded-r bg-series-1 transition-opacity group-hover:opacity-85" style={{ width: `${Math.max((s.reached / max) * 100, s.reached ? 0.8 : 0)}%` }} />
              </span>
              <span className="text-right text-sm tabular-nums">
                <span className="font-medium">{fmtInt(s.reached)}</span>
                {s.conversion !== null && <span className="ml-2 text-ink-2">{fmtPct(s.conversion)}</span>}
              </span>
              <span role="tooltip" className="pointer-events-none absolute left-36 top-7 z-10 hidden w-72 rounded-md bg-ink px-3 py-2 text-xs text-surface shadow-lg group-hover:block group-focus-visible:block">
                {tip}
              </span>
            </li>
          );
        })}
      </ol>
      <figcaption className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-2">
        <span>Число: скільки блогерів дійшли до етапу; % — конверсія з попереднього.</span>
        {funnel.exits.map((e) => (
          <span key={e.status}>
            {e.label}: <span className="tabular-nums text-ink">{fmtInt(e.current)}</span>
          </span>
        ))}
        <span>* відкриття — орієнтовна метрика</span>
      </figcaption>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-ink-2">Показати таблицею</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead className="text-xs text-ink-2">
            <tr><th className="font-normal">Етап</th><th className="text-right font-normal">Дійшли</th><th className="text-right font-normal">Конверсія</th><th className="text-right font-normal">Зараз на етапі</th></tr>
          </thead>
          <tbody>
            {funnel.stages.map((s) => (
              <tr key={s.status} className="border-t border-line">
                <td className="py-1">{s.label}</td>
                <td className="text-right">{fmtInt(s.reached)}</td>
                <td className="text-right">{fmtPct(s.conversion)}</td>
                <td className="text-right">{fmtInt(s.current)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
