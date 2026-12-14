"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ChannelBar } from "@/components/channel-bar";
import { CHECK_INFO } from "@/lib/messages/check-info";
import type { Platform, ReviewReason } from "@/db/schema";
import type { Fix } from "@/lib/messages/autofix";
import { approveAction, approveFixedAction, editAction, rejectAction, rewriteAction, type ActionState } from "./actions";

const idle: ActionState = { error: null, info: null };
const KIND = { initial: "Перший лист", followup_1: "Нагадування 1", followup_2: "Нагадування 2" } as const;

export type QueueItem = {
  id: string;
  status: "draft" | "needs_review" | "approved" | "rejected" | "sent" | "failed";
  kind: keyof typeof KIND;
  variant: "A" | "B";
  subject: string;
  body: string;
  model: string | null;
  reviewReasons: ReviewReason[];
  bloggerId: string;
  bloggerName: string;
  handle: string;
  sendError?: string | null;
  platform: Platform;
  profileUrl: string;
  email: string | null;
  contactOther: string | null;
};

function modelLabel(m: string | null) {
  if (!m || m === "none") return "без ШІ";
  if (m === "demo-synthetic") return "синтетичний приклад";
  return m;
}

export function MessageCard({ m, fix = null }: { m: QueueItem; fix?: Fix | null }) {
  const [editing, setEditing] = useState(false);
  const [approveState, approve, approving] = useActionState(approveAction, idle);
  const [fixedState, approveFixed, approvingFixed] = useActionState(approveFixedAction, idle);
  const [rewriteState, rewrite, rewriting] = useActionState(rewriteAction, idle);
  const [rejectState, reject, rejecting] = useActionState(rejectAction, idle);
  const [editState, edit, saving] = useActionState(editAction, idle);
  const busy = approving || rejecting || saving || approvingFixed || rewriting;
  const state = [editState, approveState, fixedState, rewriteState, rejectState].find((s) => s.error || s.info) ?? idle;
  const flagged = m.status === "needs_review";

  return (
    <article className="space-y-3 card-shadow rounded-[24px] bg-surface p-5">
      <header className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span>
          <Link href={`/bloggers/${m.bloggerId}`} className="font-medium hover:underline">{m.bloggerName}</Link>
          <span className="text-ink-2"> @{m.handle}</span>
        </span>
        <span className="text-xs text-ink-2">{KIND[m.kind]} · шаблон {m.variant} · {modelLabel(m.model)}</span>
      </header>

      {flagged && fix && !editing && <FixView fix={fix} />}

      {m.reviewReasons.length > 0 && !fix && (
        <ul className="space-y-1 rounded-[16px] border border-line bg-page p-3 text-sm" aria-label="Що знайшла перевірка">
          {m.reviewReasons.map((r, i) => (
            <li key={i}>
              <span aria-hidden className="mr-1.5 text-serious">▲</span>
              <span className="font-medium">{CHECK_INFO[r.check].label}:</span> {r.message}
              <span className="block pl-5 text-xs text-ink-2">{CHECK_INFO[r.check].explain}</span>
            </li>
          ))}
          {flagged && (
            <li className="pt-1 text-xs text-ink-2">
              Автоматично виправити це не вийшло без ризику зіпсувати лист. Найпростіше: «Написати лист заново».
            </li>
          )}
        </ul>
      )}

      {m.status === "failed" && (
        <p role="status" className="rounded-[16px] border border-line bg-page p-3 text-sm">
          <span aria-hidden className="mr-1.5 text-critical">●</span>Не надіслано: {m.sendError ?? "невідома помилка"}
        </p>
      )}

      {editing ? (
        <form action={edit} className="space-y-2" onSubmit={() => setEditing(false)}>
          <input type="hidden" name="messageId" value={m.id} />
          <input name="subject" defaultValue={m.subject} aria-label="Тема" className="w-full rounded-full border border-line bg-surface px-3 py-2 text-sm" />
          <textarea name="body" defaultValue={m.body} aria-label="Текст листа" rows={9} className="w-full rounded-[16px] border border-line bg-surface px-4 py-3 text-sm leading-relaxed" />
          <div className="flex gap-2">
            <button disabled={busy} className="rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-surface disabled:opacity-50">Зберегти й перевірити</button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-full border border-line px-3 py-1.5 text-sm">Скасувати</button>
          </div>
        </form>
      ) : flagged && fix ? null : (
        <div className="text-sm">
          <p className="font-medium">{m.subject}</p>
          <p className="mt-1 whitespace-pre-line text-ink-2">{m.body}</p>
        </div>
      )}

      {!editing && m.status !== "needs_review" && (
        <div className="rounded-[18px] border border-line p-2.5">
          <p className="mb-1.5 px-1 text-xs text-ink-2">Надіслати вручну: іконка відкриває канал, 💬 копіює текст під нього, ✓ позначає надісланим</p>
          <ChannelBar
            compact
            blogger={{ id: m.bloggerId, platform: m.platform, profileUrl: m.profileUrl, email: m.email, contactOther: m.contactOther }}
            message={{ id: m.id, subject: m.subject, body: m.body, status: m.status, reasons: m.reviewReasons }}
          />
        </div>
      )}

      {!editing && flagged && (
        <div className="flex flex-wrap items-center gap-2">
          {fix ? (
            <form action={approveFixed}>
              <input type="hidden" name="messageId" value={m.id} />
              <button disabled={busy} className="rounded-full bg-ink px-3.5 py-1.5 text-sm font-medium text-surface disabled:opacity-50">
                {approvingFixed ? "Схвалюю…" : "Схвалити виправлений лист"}
              </button>
            </form>
          ) : (
            <form action={rewrite}>
              <input type="hidden" name="bloggerId" value={m.bloggerId} />
              <input type="hidden" name="kind" value={m.kind} />
              <button disabled={busy} className="rounded-full bg-ink px-3.5 py-1.5 text-sm font-medium text-surface disabled:opacity-50">
                {rewriting ? "Пишу…" : "Написати лист заново"}
              </button>
            </form>
          )}
          <form action={reject}>
            <input type="hidden" name="messageId" value={m.id} />
            <button disabled={busy} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-50">Відхилити</button>
          </form>
          <button disabled={busy} onClick={() => setEditing(true)} className="px-1 text-xs text-ink-2 underline-offset-2 hover:underline disabled:opacity-50">
            Виправити вручну
          </button>
        </div>
      )}

      {!editing && !flagged && m.status !== "approved" && (
        <div className="flex flex-wrap gap-2">
          <form action={approve}>
            <input type="hidden" name="messageId" value={m.id} />
            <button disabled={busy} className="rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-surface disabled:opacity-50">
              {m.status === "failed" ? "Спробувати ще раз" : "Схвалити"}
            </button>
          </form>
          <button disabled={busy} onClick={() => setEditing(true)} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-50">Редагувати</button>
          <form action={reject}>
            <input type="hidden" name="messageId" value={m.id} />
            <button disabled={busy} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-50">Відхилити</button>
          </form>
        </div>
      )}
      {state.error && <p role="alert" className="text-sm text-critical">{state.error}</p>}
      {state.info && <p role="status" className="text-sm text-ink-2">{state.info}</p>}
    </article>
  );
}

/** What the checks found, what was changed, and the corrected letter: the person only approves. */
function FixView({ fix }: { fix: Fix }) {
  return (
    <div className="space-y-3">
      <ul className="space-y-2 rounded-[16px] bg-surface-2 p-3 text-sm" aria-label="Що знайдено і як виправлено">
        {fix.changes.map((c, i) => (
          <li key={i}>
            <p>
              <span aria-hidden className="mr-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-mint text-[10px] text-mint-ink">✓</span>
              <span className="font-medium">Знайдено: {c.label}.</span> <span className="text-ink-2">{c.found}</span>
            </p>
            <p className="mt-1 pl-5">
              {c.after === null ? (
                <>Прибрано: <del className="rounded bg-rose px-1 text-rose-ink">{c.before}</del></>
              ) : (
                <>
                  Було <del className="rounded bg-rose px-1 text-rose-ink">{c.before}</del> → стало{" "}
                  <ins className="rounded bg-mint px-1 text-mint-ink no-underline">{c.after}</ins>
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
      <div className="text-sm">
        <p className="mb-1 text-xs text-ink-2">Лист після виправлення: усі перевірки пройдено</p>
        <p className="font-medium">{fix.subject}</p>
        <p className="mt-1 whitespace-pre-line text-ink-2">{fix.body}</p>
      </div>
    </div>
  );
}
