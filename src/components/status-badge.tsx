import type { BloggerStatus } from "@/db/schema";
import { STATUS_LABEL } from "@/lib/funnel/statuses";

// Neutral pill + a small glyph; status colors are reserved for alerts, so funnel stages are not color-coded.
const GLYPH: Partial<Record<BloggerStatus, string>> = { replied: "↩", agreed: "✓", published: "★", declined: "✕", no_response: "…" };

export function StatusBadge({ status }: { status: BloggerStatus }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface px-2 py-0.5 text-xs">
      {GLYPH[status] && <span aria-hidden>{GLYPH[status]}</span>}
      {STATUS_LABEL[status]}
    </span>
  );
}
