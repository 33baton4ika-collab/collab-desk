"use client";

import { Plus } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { CHANNEL_LABEL } from "@/lib/contact-channels";
import { addContactAction } from "./actions";


const field = "w-full rounded-[14px] border border-line bg-surface px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-series-1";

/** Add a CRM note: channel, what was said, the next step. Clears itself after saving. */
export function ContactForm({ bloggerId, defaultChannel }: { bloggerId: string; defaultChannel: keyof typeof CHANNEL_LABEL }) {
  const [state, action, pending] = useActionState(addContactAction, { error: null, ok: 0 });
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state.ok]);
  return (
    <form ref={form} action={action} className="space-y-2 rounded-[20px] bg-surface-2 p-3">
      <input type="hidden" name="bloggerId" value={bloggerId} />
      <div className="flex flex-wrap gap-2">
        <select name="channel" defaultValue={defaultChannel} aria-label="Канал" className={`${field} w-auto`}>
          {Object.entries(CHANNEL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input name="nextStep" placeholder="Наступний крок (необов’язково)" aria-label="Наступний крок" maxLength={300} className={`${field} min-w-48 flex-1`} />
      </div>
      <textarea name="summary" required rows={2} maxLength={1000} placeholder="Про що говорили: відповідь, умови, домовленості" aria-label="Про що говорили" className={`${field} resize-y`} />
      <div className="flex items-center justify-between gap-2">
        <span role={state.error ? "alert" : "status"} className={`text-xs ${state.error ? "text-critical" : "text-ink-2"}`}>
          {state.error ?? (state.ok ? "Збережено в журналі." : "")}
        </span>
        <button disabled={pending} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-medium text-surface disabled:opacity-50">
          <Plus aria-hidden size={15} /> Додати запис
        </button>
      </div>
    </form>
  );
}
