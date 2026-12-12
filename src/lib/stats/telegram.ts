import { parse } from "node-html-parser";
import { parseCompactNumber } from "./compact-number";

export type ChannelStats = {
  title: string | null;
  subscribers: number;
  avgViews: number | null;
  postsPerWeek: number | null;
  recentTitles: string[];
  postsSeen: number;
};

export class StatsError extends Error {
  constructor(
    message: string,
    readonly kind: "not_found" | "private" | "parse" | "blocked" | "network" | "config" | "quota",
  ) {
    super(message);
  }
}

/**
 * Parse the public web preview https://t.me/s/<channel>. Server-rendered HTML, no login.
 * Pure function: the Playwright worker and the "refresh" button both feed it page HTML.
 */
export function parseTelegramPreview(html: string, now = new Date()): ChannelStats {
  const root = parse(html);

  // t.me/s/<name> of a private group or a user redirects to the plain t.me card without counters
  const counters = root.querySelectorAll(".tgme_channel_info_counter");
  const subsCounter = counters.find((c) => /subscriber|підписник|подписчик/i.test(c.querySelector(".counter_type")?.text ?? ""));
  if (!subsCounter) {
    if (root.querySelector(".tgme_page_title") && !root.querySelector(".tgme_channel_info")) {
      throw new StatsError("немає публічного перегляду t.me/s: канал не існує, приватний, або це група чи особистий акаунт", "private");
    }
    throw new StatsError("не вдалося розпізнати кількість підписників на t.me/s", "parse");
  }
  const subscribers = parseCompactNumber(subsCounter.querySelector(".counter_value")?.text);
  if (subscribers === null) throw new StatsError("не вдалося розпізнати кількість підписників на t.me/s", "parse");

  const posts = root.querySelectorAll(".tgme_widget_message_wrap").map((w) => {
    const views = parseCompactNumber(w.querySelector(".tgme_widget_message_views")?.text);
    const dt = w.querySelector("time")?.getAttribute("datetime");
    const text = w.querySelector(".tgme_widget_message_text")?.text.trim() ?? "";
    return { views, date: dt ? new Date(dt) : null, text };
  });

  const viewed = posts.map((p) => p.views).filter((v): v is number => v !== null);
  const dates = posts.map((p) => p.date).filter((d): d is Date => !!d && !Number.isNaN(d.getTime())).sort((a, b) => a.getTime() - b.getTime());
  let postsPerWeek: number | null = null;
  if (dates.length >= 2) {
    // posts per week over the span covered by the page, up to now
    const spanDays = Math.max(1, (now.getTime() - dates[0].getTime()) / 86_400_000);
    postsPerWeek = Math.round((dates.length / spanDays) * 7 * 10) / 10;
  }

  const recentTitles = posts
    .filter((p) => p.text)
    .slice(-3)
    .reverse()
    .map((p) => firstLine(p.text));

  return {
    title: root.querySelector(".tgme_channel_info_header_title")?.text.trim() || null,
    subscribers,
    // the median is robust to one viral post
    avgViews: viewed.length ? median(viewed) : null,
    postsPerWeek,
    recentTitles,
    postsSeen: posts.length,
  };
}

function firstLine(text: string): string {
  const line = text.split(/\n/)[0].trim();
  return line.length > 90 ? `${line.slice(0, 87)}…` : line;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

/** The "refresh" button path: plain HTTP is enough because t.me/s is server-rendered. */
export async function fetchTelegramStats(handle: string, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<ChannelStats> {
  if (!/^[a-z0-9_]{4,64}$/i.test(handle)) throw new StatsError("нік каналу має неприпустимий формат", "not_found");
  let res: Response;
  try {
    res = await fetchImpl(`https://t.me/s/${handle}`, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; CollabDeskStats/1.0)", "accept-language": "en" },
      redirect: "manual", // a redirect away from /s/ means there is no public preview
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new StatsError(`t.me недоступний: ${(e as Error).message}`, "network");
  }
  if (res.status >= 300 && res.status < 400) throw new StatsError("немає публічного перегляду t.me/s: канал не існує, приватний, або це група чи особистий акаунт", "private");
  if (res.status === 404) throw new StatsError("канал не знайдено", "not_found");
  if (res.status === 429) throw new StatsError("t.me тимчасово обмежив запити, спробуйте пізніше", "blocked");
  if (!res.ok) throw new StatsError(`t.me відповів помилкою ${res.status}`, "network");
  return parseTelegramPreview(await res.text(), now);
}
