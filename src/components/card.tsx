import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

export function Card({ id, title, subtitle, action, children, className = "" }: {
  id?: string; title?: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section id={id} className={`card-shadow scroll-mt-6 rounded-[26px] bg-surface p-5 ${className}`}>
      {(title || action) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-base font-semibold tracking-tight">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-2">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** Week-over-week change: arrow + number, never colour alone. */
export function Delta({ now, prev }: { now: number; prev: number }) {
  const d = now - prev;
  const Icon = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : Minus;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs text-ink-2" title={`Попередній тиждень: ${prev}`}>
      <Icon aria-hidden size={13} />
      {d === 0 ? "без змін" : Math.abs(d)}
    </span>
  );
}

export function Stat({ label, value, sub, accent = false, className = "" }: {
  label: string; value: React.ReactNode; sub?: React.ReactNode; accent?: boolean; className?: string;
}) {
  return (
    <div className={`card-shadow flex min-h-28 flex-col justify-between rounded-[22px] p-4 ${accent ? "bg-accent text-accent-ink" : "bg-surface"} ${className}`}>
      <div className={`text-xs leading-snug ${accent ? "" : "text-ink-2"}`}>{label}</div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
        <div className="text-[2rem] font-semibold leading-none tracking-tight tabular-nums">{value}</div>
        {typeof sub === "string" ? <span className={`text-xs leading-snug ${accent ? "" : "text-ink-2"}`}>{sub}</span> : sub}
      </div>
    </div>
  );
}

export function Chip({ children, tone = "plain", className = "" }: { children: React.ReactNode; tone?: "plain" | "accent" | "dark" | "dot"; className?: string }) {
  const tones = {
    plain: "bg-surface-2 text-ink",
    accent: "bg-accent text-accent-ink",
    dark: "bg-ink text-surface",
    dot: "bg-surface text-ink",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${tones[tone]} ${className}`}>
      {tone === "dot" && <span aria-hidden className="size-1.5 rounded-full bg-ink-2" />}
      {children}
    </span>
  );
}

export function Avatar({ name, className = "" }: { name: string; className?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-semibold text-ink-2 ${className}`}>
      {initials}
    </span>
  );
}

const TILE = {
  lilac: "bg-lilac text-lilac-ink",
  mint: "bg-mint text-mint-ink",
  cream: "bg-cream text-cream-ink",
  sky: "bg-sky text-sky-ink",
} as const;

/** Pastel headline tile: number, label, an icon chip and a short note. */
export function Tile({ tone, label, value, note, icon, className = "" }: {
  tone: keyof typeof TILE; label: string; value: React.ReactNode; note?: React.ReactNode; icon: React.ReactNode; className?: string;
}) {
  return (
    <div className={`flex min-h-36 flex-col justify-between rounded-[22px] p-4 ${TILE[tone]} ${className}`}>
      <div>
        <div className="text-[1.75rem] font-semibold leading-none tracking-tight tabular-nums">{value}</div>
        <div className="mt-1.5 text-xs">{label}</div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <span aria-hidden className="grid size-9 place-items-center rounded-[11px] bg-white text-current">{icon}</span>
        {note && <span className="text-xs">{note}</span>}
      </div>
    </div>
  );
}

/**
 * Small trend line (one series, 2px, last point marked). Every point has a tooltip,
 * and the numbers are in the accessible label, so the line is never the only carrier.
 */
export function Trend({ values, labels, describe }: { values: number[]; labels: string[]; describe: string }) {
  const W = 300, H = 64, pad = 6;
  const max = Math.max(1, ...values);
  const x = (i: number) => pad + (i * (W - 2 * pad)) / Math.max(1, values.length - 1);
  const y = (v: number) => H - pad - (v / max) * (H - 2 * pad);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const last = values.length - 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-16 w-full overflow-visible" role="img" aria-label={`${describe}: ${values.map((v, i) => `${labels[i]} ${v}`).join(", ")}`}>
      <path d={`${d} L${x(last)} ${H} L${x(0)} ${H} Z`} fill="var(--series-1)" opacity="0.1" />
      <path d={d} fill="none" stroke="var(--series-1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r={i === last ? 4.5 : 9} fill={i === last ? "var(--series-1)" : "transparent"} stroke={i === last ? "var(--surface)" : "none"} strokeWidth="2" vectorEffect="non-scaling-stroke">
          <title>{`${labels[i]}: ${v}`}</title>
        </circle>
      ))}
    </svg>
  );
}
