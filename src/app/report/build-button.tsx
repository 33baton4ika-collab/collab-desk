"use client";

import { useActionState } from "react";
import { buildReportAction } from "./actions";

export function BuildButton() {
  const [state, action, pending] = useActionState(buildReportAction, { error: null });
  return (
    <form action={action} className="space-y-1 print:hidden">
      <button disabled={pending} className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-surface disabled:opacity-50">
        {pending ? "Збираю…" : "Зібрати звіт за тиждень"}
      </button>
      {state.error && <p role="alert" className="text-sm text-critical">{state.error}</p>}
    </form>
  );
}
