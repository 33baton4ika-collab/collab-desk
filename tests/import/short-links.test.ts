import { describe, expect, it } from "vitest";
import { bloggers, workspaces } from "@/db/schema";
import { mapHeaders, parseCsv } from "@/lib/import/parse";
import { importTable } from "@/lib/import/run-import";
import { isShortLink, resolveShortLink, type Fetcher } from "@/lib/import/short-links";
import { createTestDb } from "../helpers/db";

const redirectTo = (map: Record<string, string>): Fetcher => async (url) =>
  map[url]
    ? new Response(null, { status: 301, headers: { location: map[url] } })
    : new Response("not found", { status: 404 });

describe("TikTok short links", () => {
  it("recognises share links but not profiles", () => {
    expect(isShortLink("https://vt.tiktok.com/ZSGMGG6tj/")).toBe(true);
    expect(isShortLink("vm.tiktok.com/ZMabc/")).toBe(true);
    expect(isShortLink("https://www.tiktok.com/t/ZT8abc/")).toBe(true);
    expect(isShortLink("https://www.tiktok.com/@louise")).toBe(false);
    expect(isShortLink("t.me/olga")).toBe(false);
  });

  it("follows the redirect without loading the page", async () => {
    const full = "https://www.tiktok.com/@louisesomewhere/video/7703607185372106006?_r=1";
    const calls: RequestInit[] = [];
    const fetcher: Fetcher = async (url, init) => {
      calls.push(init);
      return redirectTo({ "https://vt.tiktok.com/ZSGMGG6tj/": full })(url, init);
    };
    expect(await resolveShortLink("https://vt.tiktok.com/ZSGMGG6tj/", fetcher)).toBe(full);
    expect(calls[0].redirect).toBe("manual");
  });

  it("gives up quietly when the platform does not answer", async () => {
    expect(await resolveShortLink("https://vt.tiktok.com/x/", redirectTo({}))).toBeNull();
    const broken: Fetcher = async () => { throw new Error("offline"); };
    expect(await resolveShortLink("https://vt.tiktok.com/x/", broken)).toBeNull();
  });

  it("imports the author of a shared video, and explains a dead short link", async () => {
    const db = await createTestDb();
    const [{ id: ws }] = await db.insert(workspaces).values({ kind: "team", name: "T" }).returning({ id: workspaces.id });
    const csv = "канал,посилання,опис\nLouise,https://vt.tiktok.com/ZSGMGG6tj/,подорожі\nX,https://vt.tiktok.com/dead/,\n";
    const fetcher = redirectTo({
      "https://vt.tiktok.com/ZSGMGG6tj/": "https://www.tiktok.com/@louisesomewhere/video/7703607185372106006?_r=1",
    });

    const report = await importTable(db, ws, parseCsv(csv), "csv", { fetcher });

    expect(report.unknownColumns).toEqual([]);
    expect(report.created).toBe(1);
    const [b] = await db.select().from(bloggers);
    expect(b).toMatchObject({ name: "Louise", platform: "tiktok", profileUrl: "https://tiktok.com/@louisesomewhere", notes: "подорожі" });
    expect(report.errors).toHaveLength(1);
    expect(report.errors[0]).toMatchObject({ row: 3 });
    expect(report.errors[0].message).toContain("коротке посилання");
  });

  it("maps «канал» and «опис» columns", () => {
    expect(mapHeaders(["Канал", "Опис"]).mapping).toEqual(["name", "notes"]);
  });
});
