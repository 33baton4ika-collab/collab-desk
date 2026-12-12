import { StatsError, type ChannelStats } from "./telegram";

const API = "https://www.googleapis.com/youtube/v3";
type Fetch = typeof fetch;

/** Which channels.list filter to use for a normalized profile URL (see lib/import/normalize). */
export function youtubeLookup(profileUrlNorm: string): { param: "forHandle" | "id" | "forUsername"; value: string } | null {
  const path = profileUrlNorm.replace(/^youtube\.com\//, "");
  if (path.startsWith("@")) return { param: "forHandle", value: path };
  if (path.startsWith("channel/")) return { param: "id", value: path.slice(8) };
  if (path.startsWith("user/")) return { param: "forUsername", value: path.slice(5) };
  if (path.startsWith("c/")) return { param: "forHandle", value: `@${path.slice(2)}` }; // custom URLs usually match the handle
  return null;
}

type YtError = { error?: { code?: number; message?: string; errors?: { reason?: string }[] } };

async function call<T>(f: Fetch, path: string, params: Record<string, string>, key: string): Promise<T> {
  const url = `${API}/${path}?${new URLSearchParams({ ...params, key })}`;
  let res: Response;
  try {
    res = await f(url, { signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    throw new StatsError(`YouTube API недоступний: ${(e as Error).message}`, "network");
  }
  const data = (await res.json().catch(() => ({}))) as T & YtError;
  if (res.ok) return data;
  const reason = data.error?.errors?.[0]?.reason ?? "";
  if (/quota/i.test(reason)) throw new StatsError("вичерпано денну квоту YouTube Data API", "quota");
  if (/keyInvalid|forbidden|accessNotConfigured|API_KEY/i.test(reason + (data.error?.message ?? ""))) {
    throw new StatsError("ключ YouTube Data API недійсний або API не ввімкнено в Google Cloud", "config");
  }
  throw new StatsError(`YouTube API: ${data.error?.message ?? `помилка ${res.status}`}`, "network");
}

/** Official YouTube Data API v3: 3 quota units per channel (of 10 000 a day). */
export async function fetchYoutubeStats(profileUrlNorm: string, key: string, f: Fetch = fetch, now = new Date()): Promise<ChannelStats> {
  const lookup = youtubeLookup(profileUrlNorm);
  if (!lookup) throw new StatsError("не вдалося визначити канал YouTube з посилання", "not_found");

  type Channels = { items?: { snippet?: { title?: string }; statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean }; contentDetails?: { relatedPlaylists?: { uploads?: string } } }[] };
  const ch = await call<Channels>(f, "channels", { part: "snippet,statistics,contentDetails", [lookup.param]: lookup.value }, key);
  const c = ch.items?.[0];
  if (!c) throw new StatsError("YouTube: канал не знайдено", "not_found");
  if (c.statistics?.hiddenSubscriberCount) throw new StatsError("автор приховав кількість підписників", "private");
  const subscribers = Number(c.statistics?.subscriberCount);
  if (!Number.isFinite(subscribers)) throw new StatsError("YouTube не повернув кількість підписників", "parse");

  const uploads = c.contentDetails?.relatedPlaylists?.uploads;
  let videos: { id: string; title: string; date: Date }[] = [];
  if (uploads) {
    type Items = { items?: { snippet?: { title?: string; resourceId?: { videoId?: string }; publishedAt?: string }; contentDetails?: { videoId?: string; videoPublishedAt?: string } }[] };
    const pl = await call<Items>(f, "playlistItems", { part: "snippet,contentDetails", playlistId: uploads, maxResults: "10" }, key);
    videos = (pl.items ?? [])
      .map((i) => ({
        id: i.contentDetails?.videoId ?? i.snippet?.resourceId?.videoId ?? "",
        title: i.snippet?.title ?? "",
        date: new Date(i.contentDetails?.videoPublishedAt ?? i.snippet?.publishedAt ?? ""),
      }))
      .filter((v) => v.id && !Number.isNaN(v.date.getTime()));
  }

  let avgViews: number | null = null;
  if (videos.length) {
    type Vids = { items?: { statistics?: { viewCount?: string } }[] };
    const vs = await call<Vids>(f, "videos", { part: "statistics", id: videos.map((v) => v.id).join(",") }, key);
    const counts = (vs.items ?? []).map((v) => Number(v.statistics?.viewCount)).filter(Number.isFinite).sort((a, b) => a - b);
    if (counts.length) {
      const mid = Math.floor(counts.length / 2);
      avgViews = counts.length % 2 ? counts[mid] : Math.round((counts[mid - 1] + counts[mid]) / 2);
    }
  }

  let postsPerWeek: number | null = null;
  if (videos.length >= 2) {
    const oldest = Math.min(...videos.map((v) => v.date.getTime()));
    const spanDays = Math.max(1, (now.getTime() - oldest) / 86_400_000);
    postsPerWeek = Math.round((videos.length / spanDays) * 7 * 10) / 10;
  }

  return {
    title: c.snippet?.title ?? null,
    subscribers,
    avgViews,
    postsPerWeek,
    recentTitles: [...videos].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 3).map((v) => v.title),
    postsSeen: videos.length,
  };
}
