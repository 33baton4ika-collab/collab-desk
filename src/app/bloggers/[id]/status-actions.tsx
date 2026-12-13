"use client";

import { useActionState } from "react";
import type { BloggerStatus } from "@/db/schema";
import { MANUAL_TRANSITIONS, STATUS_LABEL } from "@/lib/funnel/statuses";
import { changeStatusAction } from "./actions";

const PRIMARY: BloggerStatus[] = ["replied", "agreed", "published"];

export function StatusActions({ bloggerId, status }: { bloggerId: string; status: BloggerStatus }) {
  const [state, action, pending] = useActionState(changeStatusAction, { error: null });
  const options = MANUAL_TRANSITIONS[status];
  if (!options.length) return null;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="bloggerId" value={bloggerId} />
      <div className="flex flex-wrap gap-2">
        {options.map((to) => (
          <button
            key={to}
            name="to"
            value={to}
            disabled={pending}
            className={
              PRIMARY.includes(to)
                ? "rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-surface disabled:opacity-50"
                : "rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-50"
            }
          >
            {to === "replied" ? "Відповів ↩" : STATUS_LABEL[to]}
          </button>
        ))}
      </div>
      {state.error && <p role="alert" className="text-sm text-critical">{state.error}</p>}
    </form>
  );
}
