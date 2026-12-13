"use client";

import { BarChart3, FileText, LayoutGrid, MailCheck, Settings, Upload, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

export type NavCounts = { bloggers?: number; queue?: number };

const GROUPS: { label: string; items: { href: string; label: string; icon: LucideIcon; count?: keyof NavCounts }[] }[] = [
  {
    label: "Аутріч",
    items: [
      { href: "/", label: "Дашборд", icon: LayoutGrid },
      { href: "/bloggers", label: "Блогери", icon: Users, count: "bloggers" },
      { href: "/queue", label: "Черга схвалення", icon: MailCheck, count: "queue" },
    ],
  },
  {
    label: "Аналітика",
    items: [
      { href: "/analytics", label: "Хто відповідає", icon: BarChart3 },
      { href: "/report", label: "Звіт", icon: FileText },
    ],
  },
  {
    label: "Дані",
    items: [
      { href: "/import", label: "Імпорт", icon: Upload },
      { href: "/settings", label: "Налаштування", icon: Settings },
    ],
  },
];

function Links({ path, counts }: { path: string | null; counts: NavCounts }) {
  return (
    <nav aria-label="Головне меню" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:gap-4 md:overflow-visible md:px-0 md:pb-0">
      {GROUPS.map((g) => (
        <div key={g.label} className="flex gap-1 md:flex-col md:gap-0.5">
          <div className="hidden px-3 pb-1 text-xs text-ink-2 md:block">{g.label}</div>
          {g.items.map((i) => {
            const active = path !== null && (i.href === "/" ? path === "/" : path.startsWith(i.href));
            const n = i.count ? counts[i.count] : undefined;
            const Icon = i.icon;
            return (
              <Link
                key={i.href}
                href={i.href}
                aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full px-3 py-2 text-sm transition-colors ${
                  active ? "bg-ink font-medium text-surface" : "text-ink hover:bg-surface-2"
                }`}
              >
                <Icon aria-hidden size={18} strokeWidth={1.8} />
                <span className="flex-1">{i.label}</span>
                {n !== undefined && n > 0 && (
                  <span className={`hidden text-xs tabular-nums md:inline ${active ? "text-surface/70" : "text-ink-2"}`}>{n}</span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function ActiveLinks({ counts }: { counts: NavCounts }) {
  return <Links path={usePathname()} counts={counts} />;
}

/** The pathname is request data: the static shell ships the menu without highlight. */
export function Nav({ counts = {} }: { counts?: NavCounts }) {
  return (
    <Suspense fallback={<Links path={null} counts={counts} />}>
      <ActiveLinks counts={counts} />
    </Suspense>
  );
}
