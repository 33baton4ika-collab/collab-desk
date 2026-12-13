"use client";

import { useActionState } from "react";
import { sendApprovedAction, testEmailAction, type ActionState } from "./actions";

const idle: ActionState = { error: null, info: null };

function Msg({ s }: { s: ActionState }) {
  if (s.error) return <p role="alert" className="text-sm text-critical">{s.error}</p>;
  if (s.info) return <p role="status" className="text-sm text-ink-2">{s.info}</p>;
  return null;
}

export function SendPanel({ approved, isDemo, emailConfigured }: { approved: number; isDemo: boolean; emailConfigured: boolean }) {
  const [sendState, send, sending] = useActionState(sendApprovedAction, idle);
  const [testState, test, testing] = useActionState(testEmailAction, idle);
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="space-y-2 card-shadow rounded-[24px] bg-surface p-5">
        <h3 className="text-sm font-medium">Відправка</h3>
        <p className="text-xs text-ink-2">
          {isDemo
            ? "У демо листи вигаданим блогерам не надсилаються: відправка моделюється і записується в історію, щоб далі працювали нагадування й аналітика."
            : emailConfigured
              ? "Схвалені листи підуть через Resend."
              : "Resend не налаштовано: схвалені листи чекатимуть."}
        </p>
        <form action={send}>
          <button disabled={sending || approved === 0} className="rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-surface disabled:opacity-40">
            {sending ? "Надсилаю…" : `Надіслати схвалені (${approved})`}
          </button>
        </form>
        <Msg s={sendState} />
      </div>
      <div className="space-y-2 card-shadow rounded-[24px] bg-surface p-5">
        <h3 className="text-sm font-medium">Надіслати собі тестовий лист</h3>
        <p className="text-xs text-ink-2">
          Справжній лист через Resend на вашу адресу, щоб побачити, як він виглядає. До 3 на день.
          {emailConfigured && " Поки в проєкту немає власного домену, Resend доставляє лише на адресу власника акаунта, і сайт про це скаже."}
        </p>
        <form action={test} className="flex flex-wrap gap-2">
          <input name="email" type="email" required placeholder="you@example.com" aria-label="Ваш email" className="min-w-0 flex-1 rounded-full border border-line bg-surface px-3 py-1.5 text-sm" />
          <button disabled={testing || !emailConfigured} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-40">
            {testing ? "Надсилаю…" : "Надіслати"}
          </button>
        </form>
        {!emailConfigured && <p className="text-xs text-ink-2">Відправку пошти на цьому сайті ще не налаштовано.</p>}
        <Msg s={testState} />
      </div>
    </div>
  );
}
