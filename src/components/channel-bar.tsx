"use client";

import { Check, Link as LinkIcon, Loader2, Mail, MessageSquareText, Send } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { channelDraftAction, logWrittenAction, markSentAction, type ChannelMessage } from "@/app/queue/actions";
import type { Platform } from "@/db/schema";
import { channelsFor, textFor, type Channel } from "@/lib/messages/channels";

/* brand glyphs are not in lucide: simple outlines in the same stroke style */
const Ig = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><rect x="2" y="2" width="12" height="12" rx="3.5" /><circle cx="8" cy="8" r="2.8" /><circle cx="11.6" cy="4.4" r=".6" fill="currentColor" /></svg>
);
const Tt = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M9.5 2v8.2a2.7 2.7 0 1 1-2.2-2.6" /><path d="M9.5 2c.3 1.8 1.6 3 3.5 3.2" /></svg>
);
const Yt = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><rect x="1.5" y="3.5" width="13" height="9" rx="2.5" /><path d="M7 6.2v3.6L10 8z" fill="currentColor" /></svg>
);
function Glyph({ kind }: { kind: Channel["kind"] }) {
  if (kind === "email") return <Mail aria-hidden size={16} strokeWidth={1.7} />;
  if (kind === "telegram") return <Send aria-hidden size={15} strokeWidth={1.7} />;
  if (kind === "instagram") return <Ig />;
  if (kind === "tiktok") return <Tt />;
  if (kind === "youtube") return <Yt />;
  return <LinkIcon aria-hidden size={15} strokeWidth={1.7} />;
}
const KIND_NAME: Record<Channel["kind"], string> = { email: "листа", telegram: "Telegram", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", link: "контакту" };
/** "надіслано через …" */
const VIA: Record<Channel["kind"], string> = { email: "пошту", telegram: "Telegram", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", link: "інший контакт" };

type Blogger = { id: string; platform: Platform; profileUrl: string; email: string | null; contactOther: string | null };

/**
 * One row of channels for a blogger: the icon opens the channel (email: a ready letter in the mail app),
 * the speech bubble copies the text fitted to that channel, ✓ records "sent by me" and moves the funnel.
 * The letter is written on the first click if there is none yet; a flagged letter is never handed out.
 */
export function ChannelBar({ blogger, message: initial = null, compact = false, script = null }: {
  blogger: Blogger; message?: ChannelMessage | null; compact?: boolean;
  /** later stages: a ready text without the template pipeline; ✓ then goes to the CRM log */
  script?: { subject: string; body: string; purpose: string } | null;
}) {
  const channels = channelsFor(blogger);
  const [message, setMessage] = useState<ChannelMessage | null>(initial);
  const [shown, setShown] = useState<{ ch: Channel; text: string } | null>(null);
  const [status, setStatus] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  // which channel this letter went through (only that one turns green); "earlier" when it was sent before this page opened
  const [sentKey, setSentKey] = useState<Channel["key"] | "earlier" | null>(initial?.status === "sent" ? "earlier" : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const [, start] = useTransition();

  async function ensure(): Promise<ChannelMessage | null> {
    if (message) return message;
    const r = await channelDraftAction(blogger.id);
    if (!r.ok) {
      setStatus({ tone: "err", text: r.error });
      return null;
    }
    setMessage(r.message);
    if (r.note) setStatus({ tone: "ok", text: r.note });
    return r.message;
  }

  function blocked(m: ChannelMessage) {
    if (m.status !== "needs_review") return false;
    setStatus({ tone: "err", text: `Перевірки знайшли проблему: ${m.reasons.map((x) => x.message).join("; ")}. Виправте його в розділі «Листи на перевірку».` });
    return true;
  }

  async function copyText(ch: Channel) {
    if (script) {
      const text = ch.kind === "email" ? `${script.subject}\n\n${script.body}` : textFor(ch, script);
      setShown({ ch, text });
      try {
        await navigator.clipboard.writeText(text);
        setCopyFailed(false);
        setStatus({ tone: "ok", text: `Текст скопійовано (${script.purpose}). Поправте під себе, надішліть і натисніть ✓.` });
      } catch {
        setCopyFailed(true);
        setStatus({ tone: "ok", text: "Браузер не дав скопіювати автоматично: виділіть текст нижче." });
      }
      return;
    }
    setBusy(`t-${ch.key}`);
    const m = await ensure();
    setBusy(null);
    if (!m || blocked(m)) return;
    const text = ch.kind === "email" ? `${m.subject}\n\n${m.body}` : textFor(ch, m);
    setShown({ ch, text });
    try {
      await navigator.clipboard.writeText(text);
      setStatus({ tone: "ok", text: `Текст для ${KIND_NAME[ch.kind]} скопійовано${ch.limit && text.length < m.body.length ? ` (скорочено до ${ch.limit} символів)` : ""}. Вставте й надішліть, потім натисніть ✓.` });
      setCopyFailed(false);
    } catch {
      setCopyFailed(true); // show the text even in compact mode, so it can be selected by hand
      setStatus({ tone: "ok", text: "Браузер не дав скопіювати автоматично: виділіть текст нижче." });
    }
  }

  async function openChannel(ch: Channel) {
    if (ch.kind === "email" && ch.address) {
      try {
        await navigator.clipboard.writeText(ch.address);
        setStatus({ tone: "ok", text: `Адресу скопійовано: ${ch.address}. Далі 💬 скопіює текст листа.` });
      } catch {
        setStatus({ tone: "ok", text: `Адреса: ${ch.address}` });
      }
      return;
    }
    if (ch.open) {
      window.open(ch.open, "_blank", "noopener");
      return;
    }
    if (ch.address) {
      await navigator.clipboard.writeText(ch.address).catch(() => {});
      setStatus({ tone: "ok", text: `Скопійовано: ${ch.address}` });
    }
  }

  function tick(ch: Channel) {
    if (script) {
      start(async () => {
        const r = await logWrittenAction(blogger.id, ch.kind, `${script.purpose} (${VIA[ch.kind]})`);
        if (!r.ok) return setStatus({ tone: "err", text: r.error ?? "Помилка" });
        setSentKey(ch.key);
        setStatus({ tone: "ok", text: `Записано в журнал: надіслано через ${VIA[ch.kind]}.` });
      });
      return;
    }
    if (!message) {
      setStatus({ tone: "err", text: "Спершу візьміть текст: натисніть на іконку повідомлення." });
      return;
    }
    if (blocked(message)) return;
    if (sentKey) {
      setStatus({ tone: "ok", text: "Цей лист уже позначено як надісланий." });
      return;
    }
    start(async () => {
      const r = await markSentAction(message.id, ch.key);
      if (!r.ok) return setStatus({ tone: "err", text: r.error ?? "Помилка" });
      setSentKey(ch.key);
      setStatus({ tone: "ok", text: `Позначено: надіслано через ${VIA[ch.kind]}. Воронку оновлено.` });
    });
  }

  const btn = "grid size-8 place-items-center rounded-full transition-colors hover:bg-surface disabled:opacity-40";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {channels.map((ch) => {
          const done = sentKey === ch.key;
          return (
            <span key={ch.key} className={`inline-flex items-center gap-0.5 rounded-full p-0.5 ${done ? "bg-mint text-mint-ink" : "bg-surface-2"}`}>
              <button type="button" onClick={() => openChannel(ch)} disabled={!!busy} className={btn}
                title={ch.kind === "email" ? `Скопіювати адресу: ${ch.address}` : ch.open ? `Відкрити: ${ch.label}` : `Скопіювати: ${ch.address}`}
                aria-label={ch.kind === "email" ? `Скопіювати адресу ${ch.address}` : `Відкрити ${ch.label}`}>
                {busy === `o-${ch.key}` ? <Loader2 aria-hidden size={15} className="animate-spin" /> : <Glyph kind={ch.kind} />}
              </button>
              <button type="button" onClick={() => copyText(ch)} disabled={!!busy} className={btn}
                title={`Скопіювати готовий текст для ${KIND_NAME[ch.kind]}`} aria-label={`Скопіювати готовий текст для ${KIND_NAME[ch.kind]}`}>
                {busy === `t-${ch.key}` ? <Loader2 aria-hidden size={15} className="animate-spin" /> : <MessageSquareText aria-hidden size={15} strokeWidth={1.7} />}
              </button>
              <button type="button" onClick={() => tick(ch)} disabled={!!busy}
                className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors ${done ? "bg-white/70" : "text-ink-2 hover:bg-surface hover:text-ink"}`}
                title={`Позначити: надіслано через ${VIA[ch.kind]}`} aria-label={`Надіслано через ${VIA[ch.kind]}`} aria-pressed={done}>
                <Check aria-hidden size={14} strokeWidth={2.4} /> {done ? "надіслано" : "надіслано?"}
              </button>
            </span>
          );
        })}
        {sentKey === "earlier" && <span className="text-xs text-good-text">уже надіслано</span>}
      </div>
      {status && (
        <p role={status.tone === "err" ? "alert" : "status"} className={`text-xs ${status.tone === "err" ? "text-critical" : "text-ink-2"}`}>
          {status.text}
          {status.tone === "err" && message?.status === "needs_review" && <> <Link href="/queue" className="underline">До листів на перевірку →</Link></>}
        </p>
      )}
      {shown && (!compact || copyFailed) && (
        <textarea readOnly value={shown.text} aria-label={`Текст для ${KIND_NAME[shown.ch.kind]}`} rows={6}
          className="w-full rounded-[16px] bg-surface-2 p-3 text-xs leading-relaxed outline-none" onFocus={(e) => e.currentTarget.select()} />
      )}
    </div>
  );
}
