import { Check } from "lucide-react";
import type { BloggerStatus } from "@/db/schema";
import { STAGE_HINT, STATUS_LABEL } from "@/lib/funnel/statuses";

const PATH: BloggerStatus[] = ["new", "message_ready", "sent", "replied", "agreed", "published"];

/** Where the conversation is now, on the whole path, plus what that means and what comes next. */
export function StageTrack({ status }: { status: BloggerStatus }) {
  const exit = status === "declined" || status === "no_response";
  const at = PATH.indexOf(status === "opened" ? "sent" : status);
  return (
    <div className="space-y-3">
      <ol className="flex flex-wrap items-center gap-1.5 text-xs" aria-label="Етапи розмови">
        {PATH.map((s, i) => {
          const done = !exit && i < at;
          const now = !exit && i === at;
          return (
            <li key={s} className="flex items-center gap-1.5" aria-current={now ? "step" : undefined}>
              <span
                className={
                  now
                    ? "rounded-full bg-ink px-2.5 py-1 font-medium text-surface"
                    : done
                      ? "inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-1 text-mint-ink"
                      : "rounded-full border border-line px-2.5 py-1 text-ink-2"
                }
              >
                {done && <Check aria-hidden size={12} />}
                {s === "sent" && status === "opened" ? "Надіслано, відкрито" : STATUS_LABEL[s]}
              </span>
              {i < PATH.length - 1 && <span aria-hidden className="text-ink-2">→</span>}
            </li>
          );
        })}
        {exit && <li className="rounded-full bg-rose px-2.5 py-1 font-medium text-rose-ink" aria-current="step">{STATUS_LABEL[status]}</li>}
      </ol>
      <p className="text-sm">
        <span className="font-medium">Зараз: {STATUS_LABEL[status]}.</span> <span className="text-ink-2">{STAGE_HINT[status]}</span>
      </p>
    </div>
  );
}
