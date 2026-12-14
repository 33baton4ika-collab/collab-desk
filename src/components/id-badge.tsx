import type { BloggerStatus, Platform } from "@/db/schema";
import { PLATFORM_LABEL, fmtCompact, fmtInt } from "@/lib/format";
import { StatusBadge } from "./status-badge";

/** The blogger as an ID card: name, platform, audience and the stage of the conversation. */
export function IdBadge({ b, subscribers, avgViews, promo = null }: {
  b: { name: string; handle: string; platform: Platform; niche: string | null; profileUrl: string; status: BloggerStatus; createdAt: Date };
  subscribers: number | null; avgViews: number | null;
  /** The blogger's promo code and its sales, once there is a deal. */
  promo?: { code: string; orders: number | null; revenue: number | null } | null;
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
        <div className="relative mt-4">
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
        {promo && (
          <div className="relative mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[16px] bg-ink px-3 py-2.5 text-surface">
            <div>
              <div className="text-[11px] opacity-70">Промокод</div>
              <div className="font-mono text-sm font-semibold tracking-wide">{promo.code}</div>
            </div>
            {promo.revenue !== null && (
              <div className="text-right text-[11px] opacity-80">
                {promo.orders ?? 0} замовл.
                <br />
                {fmtInt(promo.revenue)} ₴ виручки
              </div>
            )}
          </div>
        )}
        <p className="relative mt-4 border-t border-dashed border-line pt-3 text-[11px] text-ink-2">
          У базі з <span className="text-ink">{b.createdAt.toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric" })}</span>
        </p>
      </div>
    </div>
  );
}
