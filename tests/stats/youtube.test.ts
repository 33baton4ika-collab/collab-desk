import { describe, expect, it, vi } from "vitest";
import { fetchYoutubeStats, youtubeLookup } from "@/lib/stats/youtube";

const NOW = new Date("2026-12-13T00:00:00Z");
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
const err = (status: number, reason: string, message = "x") => new Response(JSON.stringify({ error: { code: status, message, errors: [{ reason }] } }), { status });

function api() {
  return vi.fn<typeof fetch>(async (input) => {
    const u = new URL(String(input));
    if (u.pathname.endsWith("/channels")) {
      return ok({ items: [{ snippet: { title: "Вигаданий канал" }, statistics: { subscriberCount: "48200", hiddenSubscriberCount: false }, contentDetails: { relatedPlaylists: { uploads: "UUx" } } }] });
    }
    if (u.pathname.endsWith("/playlistItems")) {
      return ok({ items: [
        { snippet: { title: "Новий ролик" }, contentDetails: { videoId: "v3", videoPublishedAt: "2026-12-10T10:00:00Z" } },
        { snippet: { title: "Середній ролик" }, contentDetails: { videoId: "v2", videoPublishedAt: "2026-12-03T10:00:00Z" } },
        { snippet: { title: "Старий ролик" }, contentDetails: { videoId: "v1", videoPublishedAt: "2026-11-26T10:00:00Z" } },
      ] });
    }
    return ok({ items: [{ statistics: { viewCount: "3000" } }, { statistics: { viewCount: "5000" } }, { statistics: { viewCount: "900000" } }] });
  });
}

describe("youtubeLookup", () => {
  it.each([
    ["youtube.com/@olgacooks", { param: "forHandle", value: "@olgacooks" }],
    ["youtube.com/channel/UCaBc123", { param: "id", value: "UCaBc123" }],
    ["youtube.com/user/olga", { param: "forUsername", value: "olga" }],
    ["youtube.com/c/olga", { param: "forHandle", value: "@olga" }],
  ])("%s", (url, expected) => expect(youtubeLookup(url)).toEqual(expected));
});

describe("fetchYoutubeStats", () => {
  it("collects subscribers, median views, upload frequency and titles in 3 calls; key stays in the query", async () => {
    const f = api();
    const s = await fetchYoutubeStats("youtube.com/@olgacooks", "KEY", f, NOW);
    expect(s).toMatchObject({ title: "Вигаданий канал", subscribers: 48_200, avgViews: 5000, recentTitles: ["Новий ролик", "Середній ролик", "Старий ролик"] });
    expect(s.postsPerWeek).toBe(1.3); // 3 videos over 16.6 days, rounded to 0.1
    expect(f).toHaveBeenCalledTimes(3);
    const first = new URL(String(f.mock.calls[0][0]));
    expect(first.searchParams.get("forHandle")).toBe("@olgacooks");
    expect(f.mock.calls[2][0]).toContain("id=v3%2Cv2%2Cv1");
  });

  it.each([
    [ok({ items: [] }), "not_found"],
    [ok({ items: [{ statistics: { hiddenSubscriberCount: true } }] }), "private"],
    [err(403, "quotaExceeded"), "quota"],
    [err(400, "keyInvalid"), "config"],
    [err(403, "accessNotConfigured"), "config"],
  ])("maps API answers to readable errors (%#)", async (res, kind) => {
    await expect(fetchYoutubeStats("youtube.com/@x", "K", vi.fn<typeof fetch>().mockResolvedValue(res), NOW)).rejects.toMatchObject({ kind });
  });
});
