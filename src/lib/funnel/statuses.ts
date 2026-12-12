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
  new: ["declined"],
  message_ready: ["declined"],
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
