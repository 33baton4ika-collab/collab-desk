"use client";

import { useActionState } from "react";
import { approveAllAction, generateBatchAction, type ActionState } from "./actions";

const idle: ActionState = { error: null, info: null };

export function BulkActions({ drafts, aiMode }: { drafts: number; aiMode: string }) {
  const [genState, gen, generating] = useActionState(generateBatchAction, idle);
  const [appState, approveAll, approving] = useActionState(approveAllAction, idle);
  const state = [genState, appState].find((s) => s.error || s.info) ?? idle;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <form action={approveAll}>
          <button disabled={approving || drafts === 0} className="rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-surface disabled:opacity-40">
            Схвалити всі, що пройшли перевірку ({drafts})
          </button>
        </form>
        <form action={gen}>
          <button disabled={generating} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-50">
            {generating ? "Генерую…" : "Згенерувати листи для 5 нових блогерів"}
          </button>
        </form>
        {aiMode && <span className="text-xs text-ink-2">{aiMode}</span>}
      </div>
      {state.error && <p role="alert" className="text-sm text-critical">{state.error}</p>}
      {state.info && <p role="status" className="text-sm text-ink-2">{state.info}</p>}
    </div>
  );
}
