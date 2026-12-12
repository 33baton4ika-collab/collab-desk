"use server";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { parseCsv } from "@/lib/import/parse";
import { importTable, type ImportReport } from "@/lib/import/run-import";
import { fetchSheet } from "@/lib/import/sheets";
import { requireWorkspace } from "@/lib/current-workspace";

export type ImportState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "done"; report: ImportReport; sourceNote?: string };

const MAX_FILE_BYTES = 900 * 1024; // below the 1 MB Server Action body limit

async function run(source: "csv" | "sheets" | "sample", load: () => Promise<ImportState | Parameters<typeof importTable>[2]>) {
  try {
    const loaded = await load();
    if ("status" in loaded) return loaded;
    const { db, ws } = await requireWorkspace();
    const report = await importTable(db, ws.id, loaded, source);
    revalidatePath("/import");
    return { status: "done", report } as ImportState;
  } catch (e) {
    unstable_rethrow(e); // let redirect() (no sandbox yet) through
    console.error(`[import:${source}] failed`, e);
    return { status: "error", message: "Імпорт не вдався через внутрішню помилку. Дані не змінено, спробуйте ще раз." } as ImportState;
  }
}

export async function importCsvAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: "Оберіть CSV-файл." };
  if (file.size > MAX_FILE_BYTES) return { status: "error", message: "Файл завеликий (максимум 900 КБ, це приблизно 5000 рядків)." };
  if (!/\.(csv|tsv|txt)$/i.test(file.name)) return { status: "error", message: "Потрібен файл .csv. З Excel: «Файл → Зберегти як → CSV UTF-8»." };
  return run("csv", async () => parseCsv(await file.text()));
}

export async function importSheetAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  const url = String(form.get("url") ?? "").trim();
  if (!url) return { status: "error", message: "Вставте посилання на Google Таблицю." };
  let via: string | undefined;
  let note: string | undefined;
  const result = await run("sheets", async () => {
    const r = await fetchSheet(url);
    if (!r.ok) return { status: "error", message: r.error };
    via = r.via;
    note = r.note;
    return r.table;
  });
  if (result.status === "done" && via === "csv_export") {
    result.sourceNote = note ?? "Прочитано через публічний CSV-експорт таблиці: ключ Google Sheets API ще не налаштовано.";
  }
  return result;
}

export async function importSampleAction(_prev: ImportState): Promise<ImportState> {
  return run("sample", async () =>
    parseCsv(await readFile(path.join(process.cwd(), "public/samples/bloggers-sample.csv"), "utf8")),
  );
}
