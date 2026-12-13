"use client";

import { Undo2 } from "lucide-react";
import { useActionState } from "react";
import type { BloggerStatus } from "@/db/schema";
import { MANUAL_TRANSITIONS, STATUS_LABEL } from "@/lib/funnel/statuses";
import { changeStatusAction, undoStatusAction } from "./actions";

const PRIMARY: BloggerStatus[] = ["replied", "agreed", "published"];
const LABEL: Partial<Record<BloggerStatus, string>> = {
  replied: "Відповів ↩",
  agreed: "Домовились ✓",
  published: "Інтеграція вийшла ★",
  declined: "Відмовився",
  no_response: "Так і не відповів",
};

/** Forward buttons for the next stage, and "back" that undoes the last manual click. */
export function StatusActions({ bloggerId, status, undo }: { bloggerId: string; status: BloggerStatus; undo: BloggerStatus | null }) {
  const [state, action, pending] = useActionState(changeStatusAction, { error: null });
  const [undoState, undoAction, undoing] = useActionState(undoStatusAction, { error: null });
  const options = MANUAL_TRANSITIONS[status];
  const error = state.error ?? undoState.error;
  return (
    <div className="space-y-3">
      {options.length > 0 && (
        <form action={action} className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-2">Що сталося:</span>
          <input type="hidden" name="bloggerId" value={bloggerId} />
          {options.map((to) => (
            <button
              key={to}
              name="to"
              value={to}
              disabled={pending || undoing}
              className={
                PRIMARY.includes(to)
                  ? "rounded-full bg-ink px-3.5 py-1.5 text-sm font-medium text-surface disabled:opacity-50"
                  : "rounded-full border border-line px-3.5 py-1.5 text-sm disabled:opacity-50"
              }
            >
              {LABEL[to] ?? STATUS_LABEL[to]}
            </button>
          ))}
        </form>
      )}
      {undo && (
        <form action={undoAction}>
          <input type="hidden" name="bloggerId" value={bloggerId} />
          <button disabled={pending || undoing} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3.5 py-1.5 text-sm disabled:opacity-50">
            <Undo2 aria-hidden size={15} /> Повернути на «{STATUS_LABEL[undo]}»
          </button>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-critical">{error}</p>}
    </div>
  );
}
