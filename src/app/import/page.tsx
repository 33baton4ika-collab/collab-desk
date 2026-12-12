import { desc, eq } from "drizzle-orm";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db/client";
import { importBatches } from "@/db/schema";
import { getCurrentWorkspaceId } from "@/lib/workspace";
import { ImportPanel } from "./import-panel";

export const metadata = { title: "Імпорт блогерів · Collab Desk" };

const SOURCE_LABEL = { csv: "CSV", sheets: "Google Таблиця", sample: "приклад" } as const;

async function RecentImports() {
  await connection(); // per-request data: never part of the prerendered shell
  const db = await getDb();
  const wsId = await getCurrentWorkspaceId(db);
  const rows = await db
    .select()
    .from(importBatches)
    .where(eq(importBatches.workspaceId, wsId))
    .orderBy(desc(importBatches.createdAt))
    .limit(10);
  if (!rows.length) return <p className="text-sm text-zinc-500">Імпортів ще не було.</p>;
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-zinc-500">
        <tr>
          <th className="py-1 font-normal">Коли</th>
          <th className="font-normal">Джерело</th>
          <th className="text-right font-normal">Рядків</th>
          <th className="text-right font-normal">Додано</th>
          <th className="text-right font-normal">Дублів</th>
          <th className="text-right font-normal">З помилками</th>
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {rows.map((b) => (
          <tr key={b.id} className="border-t border-zinc-100 dark:border-zinc-900">
            <td className="py-1.5">{b.createdAt.toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", dateStyle: "short", timeStyle: "short" })}</td>
            <td>{SOURCE_LABEL[b.source]}</td>
            <td className="text-right">{b.total}</td>
            <td className="text-right">{b.created}</td>
            <td className="text-right">{b.duplicates}</td>
            <td className="text-right">{new Set(b.rowErrors.filter((e) => e.kind === "error").map((e) => e.row)).size}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function ImportPage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-10 px-6 py-12">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Імпорт блогерів</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Дублі (той самий профіль іншим посиланням чи ніком) не потрапляють у базу двічі. Рядки з помилками пропускаються, і
          для кожного видно причину.
        </p>
      </header>
      <ImportPanel />
      <section className="space-y-3">
        <h2 className="text-lg font-medium">Останні імпорти</h2>
        <Suspense fallback={<p className="text-sm text-zinc-500">Завантаження…</p>}>
          <RecentImports />
        </Suspense>
      </section>
    </main>
  );
}
