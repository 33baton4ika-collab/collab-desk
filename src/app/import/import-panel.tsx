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
      <div role="tablist" className="card-shadow flex w-full rounded-full bg-surface p-1 sm:inline-flex sm:w-auto">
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
            className={`flex-1 whitespace-nowrap rounded-full px-2 py-1.5 sm:flex-none text-[13px] sm:px-3 sm:text-sm ${tab === key ? "bg-ink text-surface" : "text-ink-2 hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "sample" && (
        <form action={sampleAction} className="space-y-3">
          <p className="text-sm text-ink-2">
            22 вигадані блогери, серед яких навмисно є 2 дублі, 4 рядки з помилками і 2 з попередженнями. Так видно, як імпорт їх
            обробляє. <a className="underline" href="/samples/bloggers-sample.csv" download>Завантажити CSV</a>
          </p>
          <Submit pending={samplePending}>Імпортувати приклад</Submit>
        </form>
      )}

      {tab === "csv" && (
        <form action={csvAction} className="space-y-3">
          <p className="text-sm text-ink-2">
            Колонки: ім’я, нік, платформа, посилання, ніша, email або контакт, нотатки. Назви колонок можна українською,
            російською чи англійською. Роздільник «,» або «;».
          </p>
          <input name="file" type="file" accept=".csv,.tsv,.txt,text/csv" required className="block text-sm" />
          <Submit pending={csvPending}>Імпортувати</Submit>
        </form>
      )}

      {tab === "sheets" && (
        <form action={sheetAction} className="space-y-3">
          <p className="text-sm text-ink-2">
            Відкрийте доступ «Усі, хто має посилання — читач» і вставте посилання на потрібний аркуш.
          </p>
          <input
            name="url"
            type="url"
            required
            placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=0"
            className="card-shadow w-full rounded-full bg-surface px-4 py-2.5 text-sm outline-none"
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
      className="rounded-full bg-ink px-5 py-2 text-sm font-medium text-surface disabled:opacity-50"
    >
      {pending ? "Імпортую…" : children}
    </button>
  );
}

function Result({ state }: { state: ImportState }) {
  if (state.status === "idle") return null;
  if (state.status === "error") {
    return (
      <p role="alert" className="rounded-[18px] border border-critical/40 bg-critical/10 px-4 py-3 text-sm">
        {state.message}
      </p>
    );
  }
  const r = state.report;
  return (
    <section aria-live="polite" className="card-shadow space-y-4 rounded-[24px] bg-surface p-5">
      {state.sourceNote && <p className="text-xs text-ink-2">{state.sourceNote}</p>}
      {r.tableErrors.length > 0 ? (
        <ul className="list-disc pl-5 text-sm text-critical">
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
        <p className="text-xs text-ink-2">Колонки, які не розпізнано і пропущено: {r.unknownColumns.join(", ")}</p>
      )}
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "good" | "bad" }) {
  const color = tone === "good" ? "text-good-text" : tone === "bad" ? "text-critical" : "";
  return (
    <div>
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className={`text-2xl font-semibold tabular-nums ${color}`}>{value}</dd>
    </div>
  );
}

function RowList({ title, items, tone }: { title: string; items: ImportRowError[]; tone?: "bad" }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className={`mb-1 text-sm font-medium ${tone === "bad" ? "text-critical" : ""}`}>{title}</h3>
      <ul className="space-y-0.5 text-sm">
        {items.map((e, i) => (
          <li key={i}>
            <span className="font-mono text-xs text-ink-2">рядок {e.row}:</span> {e.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
