import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

export function Card({ title, subtitle, action, children, className = "" }: {
  title?: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={`card-shadow rounded-[26px] bg-surface p-5 ${className}`}>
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
        {sub}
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
