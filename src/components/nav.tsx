"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const ITEMS = [
  { href: "/", label: "Дашборд" },
  { href: "/bloggers", label: "Блогери" },
  { href: "/queue", label: "Черга схвалення" },
  { href: "/analytics", label: "Хто відповідає" },
  { href: "/report", label: "Звіт" },
  { href: "/import", label: "Імпорт" },
  { href: "/settings", label: "Налаштування" },
] as const;

function Links({ path }: { path: string | null }) {
  return (
    <nav aria-label="Головне меню" className="flex gap-1 md:flex-col">
      {ITEMS.map((i) => {
        const active = path !== null && (i.href === "/" ? path === "/" : path.startsWith(i.href));
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-3 py-2 text-sm ${active ? "bg-surface font-medium shadow-sm ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveLinks() {
  return <Links path={usePathname()} />;
}

/** The pathname is request data: the static shell ships the menu without highlight. */
export function Nav() {
  return (
    <Suspense fallback={<Links path={null} />}>
      <ActiveLinks />
    </Suspense>
  );
}
