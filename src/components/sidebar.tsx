import { and, count, eq, inArray } from "drizzle-orm";
import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db/client";
import { bloggers, messages } from "@/db/schema";
import { WORKSPACE_COOKIE } from "@/lib/workspace-cookie";
import { Nav, type NavCounts } from "./nav";
import { ThemeToggle } from "./theme-toggle";

/** Counts for the menu. Never redirects (the static /about page shares this layout). */
async function loadCounts(): Promise<NavCounts> {
  await connection();
  const id = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return {};
  try {
    const db = await getDb();
    const [[b], q] = await Promise.all([
      db.select({ n: count() }).from(bloggers).where(eq(bloggers.workspaceId, id)),
      db
        .select({ status: messages.status, n: count() })
        .from(messages)
        .where(and(eq(messages.workspaceId, id), inArray(messages.status, ["draft", "needs_review"])))
        .groupBy(messages.status),
    ]);
    const n = (s: string) => q.find((x) => x.status === s)?.n ?? 0;
    return { bloggers: b.n, queue: n("draft") + n("needs_review"), review: n("needs_review") };
  } catch {
    return {}; // the menu must render even if the database hiccups
  }
}

async function SidebarBody() {
  return <Nav counts={await loadCounts()} />;
}

const railBtn = "grid size-10 shrink-0 place-items-center rounded-full text-white/55 outline-none transition-colors hover:bg-white/8 hover:text-white focus-visible:ring-2 focus-visible:ring-white/70";

/** Black icon rail: logo, sections, theme switch and sandbox reset. Horizontal strip on phones. */
export function Sidebar() {
  return (
    <aside className="relative z-40 flex flex-wrap items-center gap-2 px-1 py-1 md:sticky md:flex-nowrap md:top-8 md:h-[calc(100vh-4rem)] md:w-14 md:flex-col md:px-0 md:py-3">
      <Link href="/" aria-label="Collab Desk: на дашборд" className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-cream text-[13px] font-bold text-cream-ink md:mb-4">
        CD
      </Link>
      <Suspense fallback={<Nav />}>
        <SidebarBody />
      </Suspense>
      <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0 md:mt-auto md:flex-col md:gap-2">
        <ThemeToggle className={railBtn} />
        {/* plain <a>: must not be prefetched, it creates a new sandbox */}
        <a href="/sandbox/new?next=/" rel="nofollow" aria-label="Почати демо заново: нова копія з вигаданими блогерами" title="Почати демо заново: нова копія з вигаданими блогерами" className={railBtn}>
          <RotateCcw aria-hidden size={17} strokeWidth={1.8} />
        </a>
      </div>
    </aside>
  );
}
