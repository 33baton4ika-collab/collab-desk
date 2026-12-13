import type { SliceRow } from "@/lib/analytics/slices";
import { fmtPct } from "@/lib/format";

/**
 * Dot + 95% interval per group (one hue), a dashed line at the overall rate.
 * Groups with too little data are drawn hollow and labelled, so nobody reads a pattern into 3 cases.
 * Each row is focusable with a tooltip; a table view is below.
 */
export function RateChart({ title, rows, overallRate }: { title: string; rows: SliceRow[]; overallRate: number }) {
  const max = Math.min(1, Math.max(0.3, ...rows.map((r) => r.high)) + 0.02);
  const x = (v: number) => `${(v / max) * 100}%`;
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-medium">{title}</figcaption>
      <ol className="space-y-1">
        {rows.map((r) => {
          const tip =
            `${r.label}: відповіли ${r.replies} з ${r.n} (${fmtPct(r.rate)}). Реальний діапазон: від ${fmtPct(r.low)} до ${fmtPct(r.high)}.` +
            (r.enough ? "" : " Замало даних для висновку.");
          return (
            <li key={r.key} tabIndex={0} aria-label={tip} className="group relative grid grid-cols-[7.5rem_1fr_5.5rem] items-center gap-2 rounded outline-none focus-visible:ring-2 focus-visible:ring-series-1">
              <span className={`truncate text-xs ${r.enough ? "" : "text-ink-2"}`}>{r.label}</span>
              <span className="relative h-5">
                <span aria-hidden className="absolute inset-y-0 border-l border-dashed border-axis" style={{ left: x(overallRate) }} />
                <span aria-hidden className={`absolute top-1/2 h-0.5 -translate-y-1/2 rounded ${r.enough ? "bg-series-1/40" : "bg-axis/60"}`} style={{ left: x(r.low), width: `calc(${x(r.high)} - ${x(r.low)})` }} />
                <span aria-hidden className={`absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${r.enough ? "bg-series-1" : "border-2 border-axis bg-surface"}`} style={{ left: x(r.rate) }} />
              </span>
              <span className="text-right text-xs tabular-nums">
                {fmtPct(r.rate)} <span className="text-ink-2">({r.n})</span>
              </span>
              <span role="tooltip" className="pointer-events-none absolute left-28 top-6 z-10 hidden w-64 rounded-[14px] bg-ink px-3 py-2 text-xs text-surface shadow-lg group-hover:block group-focus-visible:block">{tip}</span>
            </li>
          );
        })}
      </ol>
      <details className="text-xs">
        <summary className="cursor-pointer text-ink-2">Таблицею</summary>
        <table className="mt-1 w-full tabular-nums">
          <thead className="text-ink-2"><tr><th className="text-left font-normal">Група</th><th className="text-right font-normal">Листів</th><th className="text-right font-normal">Відповіли</th><th className="text-right font-normal">Реальний діапазон</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-line">
                <td>{r.label}{!r.enough && " *"}</td><td className="text-right">{r.n}</td><td className="text-right">{fmtPct(r.rate)}</td><td className="text-right">{fmtPct(r.low)}–{fmtPct(r.high)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-ink-2">
          Реальний діапазон: на такій кількості листів справжня частка відповідей майже напевно (з імовірністю 95%) лежить у цих межах.
          Чим більше листів, тим він вужчий. * — замало листів для висновку.
        </p>
      </details>
    </figure>
  );
}
