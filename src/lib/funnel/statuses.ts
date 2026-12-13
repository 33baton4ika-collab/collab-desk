import type { BloggerStatus } from "@/db/schema";

export const FUNNEL_STAGES = ["new", "message_ready", "sent", "opened", "replied", "agreed", "published"] as const satisfies readonly BloggerStatus[];
export const EXIT_STATUSES = ["declined", "no_response"] as const satisfies readonly BloggerStatus[];

export const STATUS_LABEL: Record<BloggerStatus, string> = {
  new: "Новий",
  message_ready: "Лист готовий",
  sent: "Надіслано",
  opened: "Відкрито",
  replied: "Відповів",
  agreed: "Домовились",
  published: "Інтеграція вийшла",
  declined: "Відмова",
  no_response: "Немає відповіді",
};

/**
 * Status changes a person may make by hand. Everything else is done by the system
 * (message generated → message_ready, sent, webhook → opened, cron → no_response).
 */
export const MANUAL_TRANSITIONS: Record<BloggerStatus, BloggerStatus[]> = {
  // the blogger may write first, or answer in another channel before our letter goes out
  new: ["replied", "declined"],
  message_ready: ["replied", "declined"],
  sent: ["replied", "declined", "no_response"],
  opened: ["replied", "declined", "no_response"],
  replied: ["agreed", "declined"],
  agreed: ["published", "declined"],
  published: [],
  declined: ["replied"], // changed their mind
  no_response: ["replied"], // late reply
};

export function canChangeManually(from: BloggerStatus, to: BloggerStatus): boolean {
  return MANUAL_TRANSITIONS[from].includes(to);
}

/** Statuses after which automatic follow-ups must stop. */
export const STOPS_FOLLOWUPS: BloggerStatus[] = ["replied", "agreed", "published", "declined", "no_response"];

/** Stages where our first letter has not gone out yet. */
export const BEFORE_SEND: BloggerStatus[] = ["new", "message_ready"];

/** What each stage means and what to do next, in plain words, for the blogger page. */
export const STAGE_HINT: Record<BloggerStatus, string> = {
  new: "Блогера додано, листа ще немає. Далі: згенерувати перший лист.",
  message_ready: "Перший лист написано, але ще не надіслано. Далі: перевірити й надіслати його в блоці «Написати».",
  sent: "Перший лист надіслано. Далі: чекати відповіді; нагадування підуть автоматично.",
  opened: "Лист надіслано й відкрито. Далі: чекати відповіді; нагадування підуть автоматично.",
  replied: "Блогер відповів. Далі: надіслати бриф і домовитися про умови.",
  agreed: "Про співпрацю домовились. Далі: дочекатися виходу інтеграції.",
  published: "Інтеграція вийшла. Воронку завершено.",
  declined: "Блогер відмовився. Якщо передумає, позначте «Відповів».",
  no_response: "Блогер не відповів ні на лист, ні на нагадування. Якщо відповість пізніше, позначте «Відповів».",
};

/** Marker on letters withdrawn because the stage was changed by hand before sending (so undo can bring them back). */
export const WITHDRAWN_BY_STAGE = "скасовано: етап змінено вручну до відправки";
