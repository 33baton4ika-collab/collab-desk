"use client";

import Link from "next/link";
import { useActionState } from "react";
import { generateFollowupsAction, type ActionState } from "./queue/actions";

const idle: ActionState = { error: null, info: null };

export function FollowupButton({ count }: { count: number }) {
  const [state, action, pending] = useActionState(generateFollowupsAction, idle);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <button disabled={pending} className="rounded-md border border-line px-2.5 py-1 text-xs disabled:opacity-50">
        {pending ? "Готую…" : `Підготувати нагадування (${Math.min(count, 5)})`}
      </button>
      {state.error && <span role="alert" className="text-xs text-critical">{state.error}</span>}
      {state.info && <span role="status" className="text-xs text-ink-2">{state.info} <Link href="/queue" className="underline">До черги →</Link></span>}
    </form>
  );
}
