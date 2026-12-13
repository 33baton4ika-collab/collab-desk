"use client";

import { Check, Link as LinkIcon, Loader2, Mail, MessageSquareText, Send } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { channelDraftAction, markSentAction, type ChannelMessage } from "@/app/queue/actions";
import type { Platform } from "@/db/schema";
import { channelHref, channelsFor, textFor, type Channel } from "@/lib/messages/channels";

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
export function ChannelBar({ blogger, message: initial = null, compact = false }: { blogger: Blogger; message?: ChannelMessage | null; compact?: boolean }) {
  const channels = channelsFor(blogger);
  const [message, setMessage] = useState<ChannelMessage | null>(initial);
  const [shown, setShown] = useState<{ ch: Channel; text: string } | null>(null);
  const [status, setStatus] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [sentVia, setSentVia] = useState<string | null>(initial?.status === "sent" ? "раніше" : null);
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
    setStatus({ tone: "err", text: `Перевірки знайшли проблему: ${m.reasons.map((x) => x.message).join("; ")}. Виправте лист у черзі.` });
    return true;
  }

  async function copyText(ch: Channel) {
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
    if (ch.kind === "email") {
      setBusy(`o-${ch.key}`);
      const m = await ensure();
      setBusy(null);
      if (!m || blocked(m)) return;
      window.location.assign(channelHref(ch, m)!); // the mail app opens a ready letter: just press Send
      setStatus({ tone: "ok", text: "Відкрито лист у поштовій програмі. Після відправки натисніть ✓." });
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
    if (!message) {
      setStatus({ tone: "err", text: "Спершу візьміть текст: натисніть на іконку повідомлення." });
      return;
    }
    if (blocked(message)) return;
    start(async () => {
      const r = await markSentAction(message.id, ch.key);
      if (!r.ok) return setStatus({ tone: "err", text: r.error ?? "Помилка" });
      setSentVia(VIA[ch.kind]);
      setStatus({ tone: "ok", text: `Позначено: надіслано через ${VIA[ch.kind]}. Воронку оновлено.` });
    });
  }

  const btn = "grid size-8 place-items-center rounded-full transition-colors hover:bg-surface disabled:opacity-40";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {channels.map((ch) => (
          <span key={ch.key} className={`inline-flex items-center gap-0.5 rounded-full p-0.5 ${sentVia ? "bg-good/10" : "bg-surface-2"}`}>
            <button type="button" onClick={() => openChannel(ch)} disabled={!!busy} className={btn}
              title={ch.kind === "email" ? `Відкрити готовий лист: ${ch.address}` : ch.open ? `Відкрити: ${ch.label}` : `Скопіювати: ${ch.address}`}
              aria-label={ch.kind === "email" ? `Відкрити готовий лист на ${ch.address}` : `Відкрити ${ch.label}`}>
              {busy === `o-${ch.key}` ? <Loader2 aria-hidden size={15} className="animate-spin" /> : <Glyph kind={ch.kind} />}
            </button>
            {ch.kind !== "youtube" && (
              <button type="button" onClick={() => copyText(ch)} disabled={!!busy} className={btn}
                title={`Скопіювати готовий текст для ${KIND_NAME[ch.kind]}`} aria-label={`Скопіювати готовий текст для ${KIND_NAME[ch.kind]}`}>
                {busy === `t-${ch.key}` ? <Loader2 aria-hidden size={15} className="animate-spin" /> : <MessageSquareText aria-hidden size={15} strokeWidth={1.7} />}
              </button>
            )}
            {ch.kind !== "youtube" && (
              <button type="button" onClick={() => tick(ch)} disabled={!!busy || !!sentVia} className={`${btn} ${sentVia ? "text-good-text" : "text-ink-2"}`}
                title="Позначити: надіслала через цей канал" aria-label={`Надіслала через ${VIA[ch.kind]}`} aria-pressed={!!sentVia}>
                <Check aria-hidden size={15} strokeWidth={2.2} />
              </button>
            )}
          </span>
        ))}
        {sentVia && <span className="text-xs text-good-text">надіслано{sentVia !== "раніше" ? ` через ${sentVia}` : ""}</span>}
      </div>
      {status && (
        <p role={status.tone === "err" ? "alert" : "status"} className={`text-xs ${status.tone === "err" ? "text-critical" : "text-ink-2"}`}>
          {status.text}
          {status.tone === "err" && message?.status === "needs_review" && <> <Link href="/queue" className="underline">До черги →</Link></>}
        </p>
      )}
      {shown && (!compact || copyFailed) && (
        <textarea readOnly value={shown.text} aria-label={`Текст для ${KIND_NAME[shown.ch.kind]}`} rows={6}
          className="w-full rounded-[16px] bg-surface-2 p-3 text-xs leading-relaxed outline-none" onFocus={(e) => e.currentTarget.select()} />
      )}
    </div>
  );
}
