import Link from "next/link";
import { Suspense } from "react";
import { StatusBadge } from "@/components/status-badge";
import { requireWorkspace } from "@/lib/current-workspace";
import { PLATFORM_LABEL, fmtCompact, fmtDate, fmtInt } from "@/lib/format";
import { listBloggers, parseListParams, type ListParams } from "@/lib/queries/bloggers";
import { ArrowDown, Download, FileSpreadsheet, Upload } from "lucide-react";
import { FilterRow, MobileFilters } from "./filters";

export const metadata = { title: "Блогери · Collab Desk" };

export default function BloggersPage({ searchParams }: PageProps<"/bloggers">) {
  return (
    <main className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Блогери</h1>
          <p className="text-sm text-ink-2">База контактів: хто це, де веде блог і на якому етапі розмова</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/import" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-medium text-surface"><Upload aria-hidden size={15} /> Додати з таблиці</Link>
          {/* plain <a>: file downloads, not pages */}
          <a href="/api/export/bloggers" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-surface px-4 text-sm font-medium"><Download aria-hidden size={15} /> Експорт CSV</a>
          <a href="/api/export/template" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-surface px-4 text-sm font-medium"><FileSpreadsheet aria-hidden size={15} /> Шаблон таблиці</a>
        </div>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[24px] bg-surface/60" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function pageHref(p: ListParams, page: number, sort = p.sort) {
  const sp = new URLSearchParams();
  for (const k of ["q", "status", "platform", "niche"] as const) if (p[k]) sp.set(k, p[k]!);
  if (sort !== "updated") sp.set("sort", sort);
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
      {/* phones: cards instead of a table that would scroll sideways */}
      <div className="space-y-2 md:hidden">
        <MobileFilters niches={r.niches} />
        <ul className="space-y-2">
          {r.rows.map((b) => (
            <li key={b.id}>
              <Link href={`/bloggers/${b.id}`} className="card-shadow block rounded-[20px] bg-surface p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{b.name}</div>
                    <div className="truncate text-xs text-ink-2">@{b.handle}</div>
                  </div>
                  <StatusBadge status={b.status} />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
                  <span>{PLATFORM_LABEL[b.platform]}</span>
                  {b.niche && <span>{b.niche}</span>}
                  {b.subscribers != null && <span className="tabular-nums">{fmtCompact(b.subscribers)} підписників</span>}
                  <span className="ml-auto">{fmtDate(b.updatedAt)}</span>
                </div>
              </Link>
            </li>
          ))}
          {r.rows.length === 0 && <li className="py-10 text-center text-sm text-ink-2">Нікого не знайдено. Спробуйте змінити фільтри.</li>}
        </ul>
      </div>
      <div className="card-shadow hidden overflow-x-auto rounded-[24px] bg-surface md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Список блогерів</caption>
          <thead className="text-left text-xs text-ink-2">
            <tr>
              <th className="px-3 pb-1 pt-3 font-normal">Статус</th>
              <th className="px-3 pb-1 pt-3 font-normal"><SortLink p={p} sort="name">Блогер</SortLink></th>
              <th className="px-3 pb-1 pt-3 font-normal">Платформа</th>
              <th className="px-3 pb-1 pt-3 font-normal">Ніша</th>
              <th className="px-3 pb-1 pt-3 text-right font-normal"><SortLink p={p} sort="subscribers">Підписники</SortLink></th>
              <th className="px-3 pb-1 pt-3 text-right font-normal"><SortLink p={p} sort="updated">Оновлено</SortLink></th>
            </tr>
            <FilterRow niches={r.niches} />
          </thead>
          <tbody>
            {r.rows.map((b) => (
              <tr key={b.id} className="border-b border-line last:border-0 hover:bg-page">
                <td className="px-3 py-2.5"><StatusBadge status={b.status} /></td>
                <td className="px-3 py-2.5">
                  <Link href={`/bloggers/${b.id}`} className="font-medium hover:underline">{b.name}</Link>
                  <div className="text-xs text-ink-2">@{b.handle}</div>
                </td>
                <td className="px-3 py-2.5">{PLATFORM_LABEL[b.platform]}</td>
                <td className="px-3 py-2.5">{b.niche ?? "—"}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{fmtCompact(b.subscribers)}</td>
                <td className="px-3 py-2.5 text-right text-xs text-ink-2">{fmtDate(b.updatedAt)}</td>
              </tr>
            ))}
            {r.rows.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-ink-2">Нікого не знайдено. Спробуйте змінити фільтри.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <nav aria-label="Сторінки" className="flex flex-wrap items-center justify-between gap-2 text-sm">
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

/** Column header that sorts the list (the active one shows an arrow). */
function SortLink({ p, sort, children }: { p: ListParams; sort: ListParams["sort"]; children: React.ReactNode }) {
  const active = p.sort === sort;
  return (
    <Link href={pageHref(p, 1, sort)} aria-label={`Сортувати: ${children}`} className={`inline-flex items-center gap-1 hover:text-ink ${active ? "font-medium text-ink" : ""}`}>
      {children}
      {active && <ArrowDown aria-hidden size={12} />}
    </Link>
  );
}
