import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parseCompactNumber } from "@/lib/stats/compact-number";
import { fetchTelegramStats, parseTelegramPreview } from "@/lib/stats/telegram";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const NOW = new Date("2026-12-13T09:00:00Z");

describe("parseCompactNumber", () => {
  it.each([
    ["8.97M", 8_970_000], ["23.4K", 23_400], ["12,3K", 12_300], ["1 234", 1234], ["1,234", 1234],
    ["950", 950], ["1.2 тис.", 1200], ["3 млн", 3_000_000], ["", null], ["n/a", null],
  ])("%s → %s", (raw, expected) => expect(parseCompactNumber(raw)).toBe(expected));
});

describe("parseTelegramPreview (markup verified against a real t.me/s page)", () => {
  const s = parseTelegramPreview(fixture("tme-channel.html"), NOW);

  it("reads subscribers and the channel title", () => {
    expect(s.subscribers).toBe(23_400);
    expect(s.title).toBe("Вигаданий кулінарний канал");
  });
  it("uses the median of views, so one viral post does not inflate the average", () => {
    expect(s.avgViews).toBe(Math.round((11_800 + 12_400) / 2));
  });
  it("estimates posts per week over the covered period", () => {
    expect(s.postsPerWeek).toBeCloseTo(4 / 12 * 7, 1);
  });
  it("keeps the first line of the latest posts as recent titles", () => {
    expect(s.recentTitles[0]).toBe("Як зберігати зелень довше");
    expect(s.recentTitles).toContain("Тиждень сніданків до 10 хвилин");
  });
  it("explains a page without a public channel preview", () => {
    expect(() => parseTelegramPreview(fixture("tme-person.html"))).toThrow(expect.objectContaining({ kind: "private" }));
  });
  it("fails loudly (status 'failed'), not silently, when Telegram changes its markup", () => {
    expect(() => parseTelegramPreview(fixture("tme-changed-markup.html"))).toThrow(expect.objectContaining({ kind: "parse" }));
  });
});

describe("fetchTelegramStats", () => {
  it("treats a redirect away from /s/ as 'no public preview'", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 302, headers: { location: "https://t.me/x" } }));
    await expect(fetchTelegramStats("some_channel", f)).rejects.toMatchObject({ kind: "private" });
  });
  it("rejects malformed handles before making any request", async () => {
    const f = vi.fn<typeof fetch>();
    await expect(fetchTelegramStats("../admin", f)).rejects.toMatchObject({ kind: "not_found" });
    expect(f).not.toHaveBeenCalled();
  });
  it("parses a successful page", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response(fixture("tme-channel.html"), { status: 200 }));
    expect((await fetchTelegramStats("demo_fixture_food", f, NOW)).subscribers).toBe(23_400);
    expect(String(f.mock.calls[0][0])).toBe("https://t.me/s/demo_fixture_food");
  });
  it("maps rate limiting and network errors", async () => {
    await expect(fetchTelegramStats("abcd", vi.fn<typeof fetch>().mockResolvedValue(new Response("", { status: 429 })))).rejects.toMatchObject({ kind: "blocked" });
    await expect(fetchTelegramStats("abcd", vi.fn<typeof fetch>().mockRejectedValue(new TypeError("x")))).rejects.toMatchObject({ kind: "network" });
  });
});
