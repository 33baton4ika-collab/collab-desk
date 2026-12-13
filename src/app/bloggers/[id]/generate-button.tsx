"use client";

import Link from "next/link";
import { useActionState } from "react";
import { generateAction, type ActionState } from "@/app/queue/actions";

const idle: ActionState = { error: null, info: null };

export function GenerateButton({ bloggerId, hasDraft }: { bloggerId: string; hasDraft: boolean }) {
  const [state, action, pending] = useActionState(generateAction, idle);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="bloggerId" value={bloggerId} />
      <button disabled={pending} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-50">
        {pending ? "Генерую і перевіряю…" : hasDraft ? "Згенерувати лист заново" : "Згенерувати лист"}
      </button>
      {state.error && <p role="alert" className="text-sm text-critical">{state.error}</p>}
      {state.info && (
        <p role="status" className="text-sm text-ink-2">
          {state.info} <Link href="/queue" className="underline">До черги →</Link>
        </p>
      )}
    </form>
  );
}
