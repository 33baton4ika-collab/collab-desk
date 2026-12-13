"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { BloggerStatus } from "@/db/schema";
import { PLATFORM_LABEL } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/funnel/statuses";

const sel = "rounded-full border border-line bg-surface px-2 py-1.5 text-sm";

/** Filters live in the URL, so a filtered list can be shared or bookmarked. */
export function Filters({ niches }: { niches: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(sp.get("q") ?? "");

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(sp);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    start(() => router.replace(`${pathname}?${next}`));
  };

  // debounce search typing
  useEffect(() => {
    if ((sp.get("q") ?? "") === q) return;
    const t = setTimeout(() => set("q", q.trim()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={pending}>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Пошук: ім’я, нік, email"
        aria-label="Пошук"
        className={`${sel} w-56`}
      />
      <select aria-label="Статус" className={sel} value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)}>
        <option value="">Усі статуси</option>
        {(Object.keys(STATUS_LABEL) as BloggerStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
      </select>
      <select aria-label="Платформа" className={sel} value={sp.get("platform") ?? ""} onChange={(e) => set("platform", e.target.value)}>
        <option value="">Усі платформи</option>
        {Object.entries(PLATFORM_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <select aria-label="Ніша" className={sel} value={sp.get("niche") ?? ""} onChange={(e) => set("niche", e.target.value)}>
        <option value="">Усі ніші</option>
        {niches.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <select aria-label="Сортування" className={sel} value={sp.get("sort") ?? "updated"} onChange={(e) => set("sort", e.target.value === "updated" ? "" : e.target.value)}>
        <option value="updated">Спершу нещодавні</option>
        <option value="subscribers">За аудиторією</option>
        <option value="name">За ім’ям</option>
      </select>
      {pending && <span className="text-xs text-ink-2">Оновлюю…</span>}
    </div>
  );
}
