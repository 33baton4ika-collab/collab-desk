"use client";

import { Bell, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type Notice = { href: string; text: string; sub?: string; tone: "alert" | "info" };

/** The bell: what needs attention right now, each item links to where it is handled. */
export function Notifications({ items }: { items: Notice[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const alerts = items.filter((i) => i.tone === "alert").length;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Сповіщення: ${items.length}`}
        className="relative grid size-11 place-items-center rounded-full bg-surface"
      >
        <Bell aria-hidden size={18} />
        {alerts > 0 && <span aria-hidden className="absolute right-3 top-3 size-2 rounded-full bg-critical" />}
      </button>
      {open && (
        <div role="dialog" aria-label="Сповіщення" className="absolute right-0 top-13 z-30 w-80 rounded-[22px] bg-surface p-3 shadow-xl ring-1 ring-line">
          <div className="mb-1 flex items-center justify-between px-1">
            <span className="text-sm font-semibold">Сповіщення</span>
            <button type="button" onClick={() => setOpen(false)} aria-label="Закрити" className="grid size-7 place-items-center rounded-full hover:bg-surface-2">
              <X aria-hidden size={14} />
            </button>
          </div>
          {items.length === 0 ? (
            <p className="px-1 py-2 text-sm text-ink-2">Усе під контролем: нічого не чекає на вас.</p>
          ) : (
            <ul className="space-y-1">
              {items.map((n, i) => (
                <li key={i}>
                  <Link href={n.href} onClick={() => setOpen(false)} className="flex gap-2.5 rounded-[14px] p-2 hover:bg-surface-2">
                    <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${n.tone === "alert" ? "bg-critical" : "bg-series-1"}`} />
                    <span className="text-sm leading-snug">
                      {n.text}
                      {n.sub && <span className="block text-xs text-ink-2">{n.sub}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
