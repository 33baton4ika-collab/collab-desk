"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

export const THEME_KEY = "cd-theme";

/** Runs in <head> before paint: the saved choice, else the OS setting. No flash of the wrong theme. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}`;

function subscribe(cb: () => void) {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
}
const read = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, read, () => null);
  const next = theme === "dark" ? "light" : "dark";
  const label = theme === "dark" ? "Світла тема" : "Темна тема";
  return (
    <button
      type="button"
      onClick={() => {
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch {}
      }}
      aria-label={label}
      title={label}
      className={className}
    >
      {theme === "dark" ? <Sun aria-hidden size={18} strokeWidth={1.8} /> : <Moon aria-hidden size={18} strokeWidth={1.8} />}
    </button>
  );
}
