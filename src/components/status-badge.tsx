import type { BloggerStatus } from "@/db/schema";
import { STATUS_LABEL } from "@/lib/funnel/statuses";

// Each stage has its own pastel and a glyph, so the stage never depends on colour alone.
const STYLE: Record<BloggerStatus, { cls: string; glyph: string }> = {
  new: { cls: "bg-mist text-mist-ink", glyph: "○" },
  message_ready: { cls: "bg-cream text-cream-ink", glyph: "✎" },
  sent: { cls: "bg-sky text-sky-ink", glyph: "→" },
  opened: { cls: "bg-sky text-sky-ink", glyph: "◉" },
  replied: { cls: "bg-lilac text-lilac-ink", glyph: "↩" },
  agreed: { cls: "bg-mint text-mint-ink", glyph: "✓" },
  published: { cls: "bg-mint text-mint-ink ring-1 ring-mint-ink/30", glyph: "★" },
  declined: { cls: "bg-rose text-rose-ink", glyph: "✕" },
  no_response: { cls: "bg-mist text-mist-ink", glyph: "…" },
};

export function StatusBadge({ status }: { status: BloggerStatus }) {
  const s = STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${s.cls}`}>
      <span aria-hidden>{s.glyph}</span>
      {STATUS_LABEL[status]}
    </span>
  );
}
