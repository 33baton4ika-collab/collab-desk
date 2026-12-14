"use client";

import { BarChart3, BookOpen, FileText, LayoutGrid, MailCheck, Settings, Upload, Users, type LucideIcon, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

export type NavCounts = { bloggers?: number; queue?: number; review?: number };

const ITEMS: { href: string; label: string; icon: LucideIcon; badge?: keyof NavCounts }[] = [
  { href: "/", label: "Дашборд", icon: LayoutGrid },
  { href: "/bloggers", label: "Блогери", icon: Users, badge: "bloggers" },
  { href: "/queue", label: "Листи на перевірку", icon: MailCheck, badge: "queue" },
  { href: "/analytics", label: "Хто відповідає", icon: BarChart3 },
  { href: "/money", label: "Інтеграції та гроші", icon: Wallet },
  { href: "/report", label: "Звіт", icon: FileText },
  { href: "/import", label: "Імпорт", icon: Upload },
  { href: "/settings", label: "Налаштування", icon: Settings },
  { href: "/guide", label: "Як це працює", icon: BookOpen },
];

/** Icon rail: a label pops out on hover/focus; the name is always in aria-label. */
function Links({ path, counts }: { path: string | null; counts: NavCounts }) {
  return (
    <nav aria-label="Головне меню" className="order-last flex w-full basis-full justify-between md:order-none md:w-auto md:basis-auto md:flex-none md:flex-col md:items-center md:justify-start md:gap-2">
      {ITEMS.map((i) => {
        const active = path !== null && (i.href === "/" ? path === "/" : path.startsWith(i.href));
        const n = i.badge ? counts[i.badge] : undefined;
        const label = n ? `${i.label}: ${n}` : i.label;
        const Icon = i.icon;
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-label={label}
            aria-current={active ? "page" : undefined}
            className={`group relative grid size-9 shrink-0 place-items-center rounded-full sm:size-10 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-white/70 ${
              active ? "bg-white/12 text-white" : "text-white/55 hover:bg-white/8 hover:text-white"
            }`}
          >
            {active && <span aria-hidden className="absolute -left-2 hidden h-5 w-[3px] rounded-full bg-white md:block" />}
            <Icon aria-hidden size={19} strokeWidth={1.8} />
            {i.href === "/queue" && !!counts.review && (
              <span aria-hidden className="absolute right-1.5 top-1.5 size-2 rounded-full bg-cream ring-2 ring-rail" />
            )}
            <span
              role="tooltip"
              className="pointer-events-none absolute left-full z-20 ml-3 hidden whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#111] shadow-lg md:group-hover:block md:group-focus-visible:block"
            >
              {i.label}
              {n ? <span className="ml-1.5 text-[#6b6d75]">{n}</span> : null}
            </span>
          </Link>
        );
      })}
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
