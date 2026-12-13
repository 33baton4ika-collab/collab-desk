import { and, count, eq, inArray } from "drizzle-orm";
import { RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db/client";
import { bloggers, messages } from "@/db/schema";
import { WORKSPACE_COOKIE } from "@/lib/workspace-cookie";
import { Nav, type NavCounts } from "./nav";

/** Counts for the menu. Never redirects (the static /about page shares this layout). */
async function loadCounts(): Promise<NavCounts & { review: number; ai: string | null }> {
  await connection();
  const id = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const ai = process.env.GEMINI_API_KEY ? "Gemini" : null;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return { review: 0, ai };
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
    return { bloggers: b.n, queue: n("draft") + n("needs_review"), review: n("needs_review"), ai };
  } catch {
    return { review: 0, ai }; // the menu must render even if the database hiccups
  }
}

async function SidebarBody() {
  const c = await loadCounts();
  return <SidebarFrame counts={c} review={c.review} ai={c.ai} />;
}

function SidebarFrame({ counts, review, ai }: { counts: NavCounts; review: number; ai: string | null }) {
  return (
    <div className="flex h-full flex-col gap-5">
      <Nav counts={counts} />
      <div className="mt-auto hidden space-y-3 md:block">
        <Link href="/queue" className="block rounded-[22px] bg-accent p-3.5 text-accent-ink transition-transform hover:-translate-y-0.5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-full bg-ink text-surface">
              <Sparkles aria-hidden size={16} />
            </span>
            <span className="text-sm leading-tight">
              <span className="block font-semibold">ШІ-листи</span>
              <span className="text-xs">{ai ? `${ai} · безкоштовно` : "режим без ШІ"}</span>
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between rounded-full bg-surface/90 px-3 py-1.5 text-xs font-medium text-ink">
            {review > 0 ? `${review} чекають перевірки` : "Черга схвалення"} <span aria-hidden>›</span>
          </div>
        </Link>
        <div className="flex items-center gap-2.5 rounded-[18px] bg-surface-2 p-2.5">
          <span className="grid size-9 place-items-center rounded-full bg-ink text-xs font-semibold text-surface">АМ</span>
          <span className="min-w-0 text-sm leading-tight">
            <span className="block truncate font-medium">Аня, маркетинг</span>
            <span className="text-xs text-ink-2">демо-акаунт</span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="card-shadow flex flex-col gap-5 rounded-[28px] bg-surface p-3 md:sticky md:top-6 md:h-[calc(100vh-3rem-2rem)] md:w-64 md:shrink-0 md:p-4">
      <div className="flex items-center justify-between gap-2 px-1 md:block">
        <Link href="/" className="flex items-center gap-2.5">
          <span aria-hidden className="grid size-9 place-items-center rounded-[12px] bg-ink text-sm font-bold text-accent">CD</span>
          <span className="whitespace-nowrap text-lg font-semibold tracking-tight">Collab Desk</span>
        </Link>
        <div className="mt-0 shrink-0 rounded-[18px] bg-surface-2 px-3 py-1.5 md:mt-4 md:py-2">
          <div className="text-xs text-ink-2">Демо-пісочниця</div>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span>дані <strong className="font-medium">синтетичні</strong></span>
            {/* plain <a>: must not be prefetched, it creates a new sandbox */}
            <a href="/sandbox/new?next=/" rel="nofollow" title="Скинути демо: нова чиста копія" className="inline-flex items-center gap-1 text-xs text-ink-2 hover:text-ink">
              <RotateCcw aria-hidden size={12} /> скинути
            </a>
          </div>
        </div>
      </div>
      <Suspense fallback={<SidebarFrame counts={{}} review={0} ai={null} />}>
        <SidebarBody />
      </Suspense>
    </aside>
  );
}
