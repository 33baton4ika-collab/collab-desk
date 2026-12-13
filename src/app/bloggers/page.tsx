import Link from "next/link";
import { Suspense } from "react";
import { StatusBadge } from "@/components/status-badge";
import { requireWorkspace } from "@/lib/current-workspace";
import { PLATFORM_LABEL, fmtCompact, fmtDate, fmtInt } from "@/lib/format";
import { listBloggers, parseListParams, type ListParams } from "@/lib/queries/bloggers";
import { Filters } from "./filters";

export const metadata = { title: "Блогери · Collab Desk" };

export default function BloggersPage({ searchParams }: PageProps<"/bloggers">) {
  return (
    <main className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Блогери</h1>
        <Link href="/import" className="text-sm underline-offset-2 hover:underline">+ Імпорт</Link>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[24px] bg-surface/60" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function pageHref(p: ListParams, page: number) {
  const sp = new URLSearchParams();
  for (const k of ["q", "status", "platform", "niche"] as const) if (p[k]) sp.set(k, p[k]!);
  if (p.sort !== "updated") sp.set("sort", p.sort);
  if (page > 1) sp.set("page", String(page));
  const s = sp.toString();
  return s ? `/bloggers?${s}` : "/bloggers";
}

async function List({ searchParams }: { searchParams: PageProps<"/bloggers">["searchParams"] }) {
  const p = parseListParams(await searchParams);
  const { db, ws } = await requireWorkspace();
  const r = await listBloggers(db, ws.id, p);

  return (
    <div className="space-y-3">
      <Filters niches={r.niches} />
      <div className="card-shadow overflow-x-auto rounded-[24px] bg-surface">
        <table className="w-full text-sm">
          <caption className="sr-only">Список блогерів</caption>
          <thead className="text-left text-xs text-ink-2">
            <tr className="border-b border-line">
              <th className="px-3 py-2 font-normal">Блогер</th>
              <th className="px-3 py-2 font-normal">Платформа</th>
              <th className="px-3 py-2 font-normal">Ніша</th>
              <th className="px-3 py-2 text-right font-normal">Аудиторія</th>
              <th className="px-3 py-2 font-normal">Статус</th>
              <th className="px-3 py-2 text-right font-normal">Оновлено</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((b) => (
              <tr key={b.id} className="border-b border-line last:border-0 hover:bg-page">
                <td className="px-3 py-2">
                  <Link href={`/bloggers/${b.id}`} className="font-medium hover:underline">{b.name}</Link>
                  <div className="text-xs text-ink-2">@{b.handle}</div>
                </td>
                <td className="px-3 py-2">{PLATFORM_LABEL[b.platform]}</td>
                <td className="px-3 py-2">{b.niche ?? "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{fmtCompact(b.subscribers)}</td>
                <td className="px-3 py-2"><StatusBadge status={b.status} /></td>
                <td className="px-3 py-2 text-right text-xs text-ink-2">{fmtDate(b.updatedAt)}</td>
              </tr>
            ))}
            {r.rows.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-ink-2">Нікого не знайдено. Спробуйте змінити фільтри.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <nav aria-label="Сторінки" className="flex items-center justify-between text-sm">
        <span className="text-ink-2">Знайдено: {fmtInt(r.total)}</span>
        <span className="flex items-center gap-3">
          {p.page > 1 ? <Link href={pageHref(p, p.page - 1)} className="hover:underline">← Попередня</Link> : <span className="text-ink-2/50">← Попередня</span>}
          <span className="tabular-nums text-ink-2">{Math.min(p.page, r.pages)} / {r.pages}</span>
          {p.page < r.pages ? <Link href={pageHref(p, p.page + 1)} className="hover:underline">Наступна →</Link> : <span className="text-ink-2/50">Наступна →</span>}
        </span>
      </nav>
    </div>
  );
}
