"use client";

import { useEffect } from "react";

/** Any unexpected error on a page: explain, offer a retry, never a blank screen. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="max-w-xl space-y-3 py-10">
      <h1 className="text-xl font-semibold">Щось пішло не так</h1>
      <p className="text-sm text-ink-2">
        Сторінку не вдалося показати. Дані не втрачено. Спробуйте ще раз; якщо не допоможе, база даних може бути тимчасово
        недоступна.
      </p>
      <button onClick={() => retry()} className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-surface">
        Спробувати ще раз
      </button>
    </main>
  );
}
