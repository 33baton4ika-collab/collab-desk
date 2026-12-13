"use client";

import { ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { BloggerStatus } from "@/db/schema";
import { PLATFORM_LABEL } from "@/lib/format";
import { FUNNEL_STAGES, EXIT_STATUSES, STATUS_LABEL } from "@/lib/funnel/statuses";

function useParam() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(sp);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    start(() => router.replace(`${pathname}?${next}`));
  };
  return { sp, set, pending };
}

/** A select with its own chevron, centred on the text (the native arrow sits low on some systems). */
function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <span className="relative inline-flex w-full items-center">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-full min-w-28 appearance-none rounded-full border border-line bg-surface pl-3 pr-8 text-xs font-normal text-ink outline-none focus-visible:ring-2 focus-visible:ring-series-1"
      >
        {children}
      </select>
      <ChevronDown aria-hidden size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-2" />
    </span>
  );
}

/** Filters live in the URL (shareable). Each one sits right above the column it filters. */
export function FilterRow({ niches }: { niches: string[] }) {
  const { sp, set, pending } = useParam();
  const [q, setQ] = useState(sp.get("q") ?? "");
  useEffect(() => {
    if ((sp.get("q") ?? "") === q) return;
    const t = setTimeout(() => set("q", q.trim()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const cell = "px-3 pb-3 pt-1 align-top font-normal";
  return (
    <tr aria-busy={pending} className="border-b border-line">
      <th className={cell}>
        <Select label="Фільтр: статус" value={sp.get("status") ?? ""} onChange={(v) => set("status", v)}>
          <option value="">Усі статуси</option>
          {([...FUNNEL_STAGES, ...EXIT_STATUSES] as BloggerStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </Select>
      </th>
      <th className={cell}>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ім’я, нік, email"
          aria-label="Пошук блогера"
          className="h-8 w-full min-w-36 rounded-full border border-line bg-surface px-3 text-xs font-normal outline-none focus-visible:ring-2 focus-visible:ring-series-1"
        />
      </th>
      <th className={cell}>
        <Select label="Фільтр: платформа" value={sp.get("platform") ?? ""} onChange={(v) => set("platform", v)}>
          <option value="">Усі</option>
          {Object.entries(PLATFORM_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </th>
      <th className={cell}>
        <Select label="Фільтр: ніша" value={sp.get("niche") ?? ""} onChange={(v) => set("niche", v)}>
          <option value="">Усі</option>
          {niches.map((n) => <option key={n} value={n}>{n}</option>)}
        </Select>
      </th>
      <th className={cell} />
      <th className={`${cell} text-right text-xs text-ink-2`}>{pending ? "Оновлюю…" : ""}</th>
    </tr>
  );
}

/** The same filters for phones, where there is no table to sit above: search on top, the rest two per row. */
export function MobileFilters({ niches }: { niches: string[] }) {
  const { sp, set, pending } = useParam();
  const [q, setQ] = useState(sp.get("q") ?? "");
  useEffect(() => {
    if ((sp.get("q") ?? "") === q) return;
    const t = setTimeout(() => set("q", q.trim()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  return (
    <div aria-busy={pending} className="grid grid-cols-2 gap-2">
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Ім’я, нік, email"
        aria-label="Пошук блогера"
        className="col-span-2 h-10 w-full rounded-full border border-line bg-surface px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-series-1"
      />
      <Select label="Фільтр: статус" value={sp.get("status") ?? ""} onChange={(v) => set("status", v)}>
        <option value="">Усі статуси</option>
        {([...FUNNEL_STAGES, ...EXIT_STATUSES] as BloggerStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
      </Select>
      <Select label="Фільтр: платформа" value={sp.get("platform") ?? ""} onChange={(v) => set("platform", v)}>
        <option value="">Усі платформи</option>
        {Object.entries(PLATFORM_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </Select>
      <Select label="Фільтр: ніша" value={sp.get("niche") ?? ""} onChange={(v) => set("niche", v)}>
        <option value="">Усі ніші</option>
        {niches.map((n) => <option key={n} value={n}>{n}</option>)}
      </Select>
      <Select label="Сортування" value={sp.get("sort") ?? ""} onChange={(v) => set("sort", v)}>
        <option value="">Свіжі зверху</option>
        <option value="name">За ім’ям</option>
        <option value="subscribers">За підписниками</option>
      </Select>
    </div>
  );
}
