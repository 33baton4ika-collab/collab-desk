"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ChannelBar } from "@/components/channel-bar";
import { CHECK_INFO } from "@/lib/messages/check-info";
import type { Platform, ReviewReason } from "@/db/schema";
import { approveAction, editAction, rejectAction, type ActionState } from "./actions";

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

export function MessageCard({ m }: { m: QueueItem }) {
  const [editing, setEditing] = useState(false);
  const [approveState, approve, approving] = useActionState(approveAction, idle);
  const [rejectState, reject, rejecting] = useActionState(rejectAction, idle);
  const [editState, edit, saving] = useActionState(editAction, idle);
  const busy = approving || rejecting || saving;
  const state = [editState, approveState, rejectState].find((s) => s.error || s.info) ?? idle;

  return (
    <article className="space-y-3 card-shadow rounded-[24px] bg-surface p-5">
      <header className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span>
          <Link href={`/bloggers/${m.bloggerId}`} className="font-medium hover:underline">{m.bloggerName}</Link>
          <span className="text-ink-2"> @{m.handle}</span>
        </span>
        <span className="text-xs text-ink-2">{KIND[m.kind]} · шаблон {m.variant} · {modelLabel(m.model)}</span>
      </header>

      {m.reviewReasons.length > 0 && (
        <ul className="space-y-1 rounded-full border border-line bg-page p-3 text-sm" aria-label="Чому лист на ручній перевірці">
          {m.reviewReasons.map((r, i) => (
            <li key={i}>
              <span aria-hidden className="mr-1.5 text-serious">▲</span>
              <span className="font-medium">{CHECK_INFO[r.check].label}:</span> {r.message}
              <span className="block pl-5 text-xs text-ink-2">{CHECK_INFO[r.check].explain}</span>
            </li>
          ))}
        </ul>
      )}

      {m.status === "failed" && (
        <p role="status" className="rounded-full border border-line bg-page p-3 text-sm">
          <span aria-hidden className="mr-1.5 text-critical">●</span>Не надіслано: {m.sendError ?? "невідома помилка"}
        </p>
      )}

      {editing ? (
        <form action={edit} className="space-y-2" onSubmit={() => setEditing(false)}>
          <input type="hidden" name="messageId" value={m.id} />
          <input name="subject" defaultValue={m.subject} aria-label="Тема" className="w-full rounded-full border border-line bg-surface px-3 py-2 text-sm" />
          <textarea name="body" defaultValue={m.body} aria-label="Текст листа" rows={9} className="w-full rounded-full border border-line bg-surface px-3 py-2 text-sm leading-relaxed" />
          <div className="flex gap-2">
            <button disabled={busy} className="rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-surface disabled:opacity-50">Зберегти й перевірити</button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-full border border-line px-3 py-1.5 text-sm">Скасувати</button>
          </div>
        </form>
      ) : (
        <div className="text-sm">
          <p className="font-medium">{m.subject}</p>
          <p className="mt-1 whitespace-pre-line text-ink-2">{m.body}</p>
        </div>
      )}

      {!editing && m.status !== "needs_review" && (
        <div className="rounded-[18px] border border-line p-2.5">
          <p className="mb-1.5 px-1 text-xs text-ink-2">Надіслати самій: іконка відкриває канал, 💬 копіює текст під нього, ✓ позначає надісланим</p>
          <ChannelBar
            compact
            blogger={{ id: m.bloggerId, platform: m.platform, profileUrl: m.profileUrl, email: m.email, contactOther: m.contactOther }}
            message={{ id: m.id, subject: m.subject, body: m.body, status: m.status, reasons: m.reviewReasons }}
          />
        </div>
      )}

      {!editing && m.status !== "approved" && (
        <div className="flex flex-wrap gap-2">
          <form action={approve}>
            <input type="hidden" name="messageId" value={m.id} />
            <button disabled={busy} className="rounded-full bg-ink px-3 py-1.5 text-sm font-medium text-surface disabled:opacity-50">
              {m.status === "needs_review" ? "Схвалити попри зауваження" : m.status === "failed" ? "Спробувати ще раз" : "Схвалити"}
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
