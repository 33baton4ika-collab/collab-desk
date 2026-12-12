"use client";

import { useActionState, useState } from "react";
import type { ImportRowError } from "@/db/schema";
import { importCsvAction, importSampleAction, importSheetAction, type ImportState } from "./actions";

const idle: ImportState = { status: "idle" };
type Tab = "csv" | "sheets" | "sample";

export function ImportPanel() {
  const [tab, setTab] = useState<Tab>("sample");
  const [csvState, csvAction, csvPending] = useActionState(importCsvAction, idle);
  const [sheetState, sheetAction, sheetPending] = useActionState(importSheetAction, idle);
  const [sampleState, sampleAction, samplePending] = useActionState(importSampleAction, idle);
  const state = { csv: csvState, sheets: sheetState, sample: sampleState }[tab];

  return (
    <div className="space-y-6">
      <div role="tablist" className="inline-flex rounded-lg border border-zinc-200 p-1 dark:border-zinc-800">
        {([
          ["sample", "Приклад таблиці"],
          ["csv", "CSV-файл"],
          ["sheets", "Google Таблиця"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-md px-3 py-1.5 text-sm ${tab === key ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "sample" && (
        <form action={sampleAction} className="space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            22 вигадані блогери, серед яких навмисно є 2 дублі, 4 рядки з помилками і 2 з попередженнями. Так видно, як імпорт їх
            обробляє. <a className="underline" href="/samples/bloggers-sample.csv" download>Завантажити CSV</a>
          </p>
          <Submit pending={samplePending}>Імпортувати приклад</Submit>
        </form>
      )}

      {tab === "csv" && (
        <form action={csvAction} className="space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Колонки: ім’я, нік, платформа, посилання, ніша, email або контакт, нотатки. Назви колонок можна українською,
            російською чи англійською. Роздільник «,» або «;».
          </p>
          <input name="file" type="file" accept=".csv,.tsv,.txt,text/csv" required className="block text-sm" />
          <Submit pending={csvPending}>Імпортувати</Submit>
        </form>
      )}

      {tab === "sheets" && (
        <form action={sheetAction} className="space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Відкрийте доступ «Усі, хто має посилання — читач» і вставте посилання на потрібний аркуш.
          </p>
          <input
            name="url"
            type="url"
            required
            placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=0"
            className="w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
          />
          <Submit pending={sheetPending}>Імпортувати</Submit>
        </form>
      )}

      <Result state={state} />
    </div>
  );
}

function Submit({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
    >
      {pending ? "Імпортую…" : children}
    </button>
  );
}

function Result({ state }: { state: ImportState }) {
  if (state.status === "idle") return null;
  if (state.status === "error") {
    return (
      <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
        {state.message}
      </p>
    );
  }
  const r = state.report;
  return (
    <section aria-live="polite" className="space-y-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      {state.sourceNote && <p className="text-xs text-zinc-500">{state.sourceNote}</p>}
      {r.tableErrors.length > 0 ? (
        <ul className="list-disc pl-5 text-sm text-red-700 dark:text-red-300">
          {r.tableErrors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      ) : (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="рядків" value={r.total} />
          <Stat label="додано" value={r.created} tone="good" />
          <Stat label="дублів" value={r.duplicates.length} />
          <Stat label="з помилками" value={new Set(r.errors.map((e) => e.row)).size} tone={r.errors.length ? "bad" : undefined} />
        </dl>
      )}
      <RowList title="Помилки: ці рядки не імпортовано" items={r.errors} tone="bad" />
      <RowList title="Дублі: пропущено" items={r.duplicates} />
      <RowList title="Попередження: рядки імпортовано" items={r.warnings} />
      {r.unknownColumns.length > 0 && (
        <p className="text-xs text-zinc-500">Колонки, які не розпізнано і пропущено: {r.unknownColumns.join(", ")}</p>
      )}
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "good" | "bad" }) {
  const color = tone === "good" ? "text-emerald-700 dark:text-emerald-400" : tone === "bad" ? "text-red-700 dark:text-red-400" : "";
  return (
    <div>
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className={`text-2xl font-semibold tabular-nums ${color}`}>{value}</dd>
    </div>
  );
}

function RowList({ title, items, tone }: { title: string; items: ImportRowError[]; tone?: "bad" }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className={`mb-1 text-sm font-medium ${tone === "bad" ? "text-red-700 dark:text-red-400" : ""}`}>{title}</h3>
      <ul className="space-y-0.5 text-sm">
        {items.map((e, i) => (
          <li key={i}>
            <span className="font-mono text-xs text-zinc-500">рядок {e.row}:</span> {e.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
