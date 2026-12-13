import type { BloggerStatus, Platform } from "@/db/schema";
import { PLATFORM_LABEL, fmtCompact } from "@/lib/format";
import { StatusBadge } from "./status-badge";

const TONES = [
  "bg-lilac text-lilac-ink", "bg-mint text-mint-ink", "bg-cream text-cream-ink", "bg-sky text-sky-ink", "bg-rose text-rose-ink",
] as const;

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Initials on a pastel chosen from the name, so the same person always gets the same colour. */
export function BloggerAvatar({ name, size = "size-20", className = "" }: { name: string; size?: string; className?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-[22px] text-2xl font-semibold ${size} ${TONES[hash(name) % TONES.length]} ${className}`}>
      {initials}
    </span>
  );
}

function stripes(seed: string): number[] {
  const out: number[] = [];
  let h = hash(seed);
  for (let i = 0; i < 28; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    out.push(1 + (h % 3));
  }
  return out;
}

/** Decorative barcode from the handle: same handle, same stripes. */
function Barcode({ seed }: { seed: string }) {
  const bars = stripes(seed);
  const xs = bars.reduce<number[]>((acc, w, i) => [...acc, i ? acc[i - 1] + bars[i - 1] * 0.9 + 1.2 : 0], []);
  return (
    <svg aria-hidden viewBox="0 0 90 28" className="h-7 w-24 text-ink">
      {bars.map((w, i) => <rect key={i} x={xs[i]} y={0} width={w * 0.9} height={28} fill="currentColor" opacity={i % 5 === 0 ? 0.35 : 0.85} />)}
    </svg>
  );
}

/** The blogger as an ID card: avatar, name, platform, audience and the stage of the conversation. */
export function IdBadge({ b, subscribers, avgViews }: {
  b: { name: string; handle: string; platform: Platform; niche: string | null; profileUrl: string; status: BloggerStatus; createdAt: Date };
  subscribers: number | null; avgViews: number | null;
}) {
  return (
    <div className="relative pt-5">
      {/* clip */}
      <span aria-hidden className="absolute left-1/2 top-0 z-10 h-10 w-16 -translate-x-1/2 rounded-[12px] bg-ink shadow-md">
        <span className="absolute left-1/2 top-2.5 h-2.5 w-8 -translate-x-1/2 rounded-full bg-surface" />
        <span className="absolute bottom-1.5 left-1/2 size-2 -translate-x-1/2 rounded-full bg-lilac" />
      </span>
      <div className="card-shadow relative overflow-hidden rounded-[26px] bg-surface p-5 pt-8">
        <span aria-hidden className="absolute -right-10 -top-10 size-40 rounded-full bg-lilac/60 blur-2xl" />
        <div className="relative flex items-start justify-between gap-3">
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-2">Collab Desk · ID</span>
          <StatusBadge status={b.status} />
        </div>
        <div className="relative mt-4 flex items-center gap-4">
          <BloggerAvatar name={b.name} />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold leading-tight tracking-tight">{b.name}</h1>
            <a href={b.profileUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-sm text-ink-2 underline-offset-2 hover:underline">@{b.handle}</a>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-ink px-2.5 py-1 font-medium text-surface">{PLATFORM_LABEL[b.platform]}</span>
              {b.niche && <span className="rounded-full bg-surface-2 px-2.5 py-1">{b.niche}</span>}
            </div>
          </div>
        </div>
        <dl className="relative mt-5 grid grid-cols-2 gap-2">
          <div className="rounded-[16px] bg-sky p-3 text-sky-ink">
            <dt className="text-[11px]">Підписники</dt>
            <dd className="text-xl font-semibold tabular-nums">{fmtCompact(subscribers)}</dd>
          </div>
          <div className="rounded-[16px] bg-cream p-3 text-cream-ink">
            <dt className="text-[11px]">Сер. перегляди</dt>
            <dd className="text-xl font-semibold tabular-nums">{fmtCompact(avgViews)}</dd>
          </div>
        </dl>
        <div className="relative mt-4 flex items-end justify-between border-t border-dashed border-line pt-3">
          <div className="text-[11px] leading-tight text-ink-2">
            У базі з<br />
            <span className="text-ink">{b.createdAt.toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric" })}</span>
          </div>
          <Barcode seed={b.handle} />
        </div>
      </div>
    </div>
  );
}
