"use client";

import { useActionState } from "react";
import { connectTelegramAction, disconnectTelegramAction, type ConnectState } from "./actions";

export function TelegramConnect({ connected, configured }: { connected: number; configured: boolean }) {
  const [state, connect, pending] = useActionState(connectTelegramAction, { url: null, error: null } as ConnectState);
  if (!configured) return <p className="text-sm text-ink-2">Бота ще не налаштовано на цьому сайті.</p>;
  return (
    <div className="space-y-3 text-sm">
      <p>
        {connected ? `Підключено чатів: ${connected}. ` : "Жоден чат ще не підключено. "}
        Бот повідомляє, коли блогер відповів, щоранку надсилає зведення «що зробити сьогодні» і відповідає на /today, /stats, /approve.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <form action={connect}>
          <button disabled={pending} className="rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-surface disabled:opacity-50">
            {pending ? "Створюю посилання…" : "Підключити Telegram"}
          </button>
        </form>
        {connected > 0 && (
          <form action={disconnectTelegramAction}>
            <button className="rounded-full border border-line px-3 py-1.5 text-sm">Відключити всі чати</button>
          </form>
        )}
      </div>
      {state.url && (
        <p className="rounded-[16px] border border-line bg-page p-3">
          Відкрийте посилання і натисніть «Start» у Telegram:{" "}
          <a href={state.url} target="_blank" rel="noopener noreferrer" className="break-all underline">{state.url}</a>
          <span className="mt-1 block text-xs text-ink-2">Посилання одноразове: після підключення ним не зможе скористатися інший чат.</span>
        </p>
      )}
      {state.error && <p role="alert" className="text-critical">{state.error}</p>}
    </div>
  );
}
