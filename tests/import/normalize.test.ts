import { describe, expect, it } from "vitest";
import { detectPlatform, normalizeHandle, normalizeProfile } from "@/lib/import/normalize";

function key(profileUrl: string, handle?: string) {
  const r = normalizeProfile({ profileUrl, handle });
  if (!r.ok) throw new Error(`${profileUrl}: ${r.error.message}`);
  return r.value;
}

describe("normalizeHandle", () => {
  it.each([
    ["@Olga_Cooks", "olga_cooks"],
    ["  olga  ", "olga"],
    ["@@double", "double"],
    ["", ""],
  ])("%s → %s", (raw, expected) => expect(normalizeHandle(raw)).toBe(expected));
});

describe("detectPlatform", () => {
  it.each([
    ["https://t.me/olga", "telegram"],
    ["telegram.me/olga", "telegram"],
    ["https://www.youtube.com/@olga", "youtube"],
    ["m.youtube.com/@olga", "youtube"],
    ["instagram.com/olga", "instagram"],
    ["https://www.tiktok.com/@olga", "tiktok"],
    ["https://example.com/olga", null],
    ["not a url", null],
  ])("%s → %s", (url, expected) => expect(detectPlatform(url)).toBe(expected));
});

describe("normalizeProfile: one blogger, many spellings", () => {
  const telegramVariants = [
    "https://t.me/Olga_Cooks",
    "http://t.me/olga_cooks/",
    "t.me/olga_cooks",
    "https://www.t.me/olga_cooks?utm_source=sheet",
    "https://t.me/s/olga_cooks",
    "https://telegram.me/olga_cooks#top",
    "  https://t.me/olga_cooks/123  ",
  ];
  it.each(telegramVariants)("telegram %s", (url) => {
    expect(key(url)).toMatchObject({
      platform: "telegram",
      profileUrlNorm: "t.me/olga_cooks",
      handleNorm: "olga_cooks",
      profileUrl: "https://t.me/olga_cooks",
    });
  });

  const youtubeVariants = [
    "https://www.youtube.com/@OlgaCooks",
    "youtube.com/@olgacooks/videos",
    "https://m.youtube.com/@olgacooks?si=abc",
  ];
  it.each(youtubeVariants)("youtube %s", (url) => {
    expect(key(url)).toMatchObject({ profileUrlNorm: "youtube.com/@olgacooks", handleNorm: "olgacooks" });
  });

  it("keeps case of YouTube channel IDs and takes handle from the column", () => {
    const v = key("https://youtube.com/channel/UCaBc123XyZ", "@OlgaCooks");
    expect(v.profileUrlNorm).toBe("youtube.com/channel/UCaBc123XyZ");
    expect(v.handleNorm).toBe("olgacooks");
  });

  it("maps legacy youtube /c/ and vanity links to the same key", () => {
    expect(key("youtube.com/c/OlgaCooks").profileUrlNorm).toBe("youtube.com/c/olgacooks");
    expect(key("youtube.com/OlgaCooks").profileUrlNorm).toBe("youtube.com/c/olgacooks");
  });

  it.each(["instagram.com/Olga.Cooks/", "https://www.instagram.com/olga.cooks/reels/", "instagr.am/olga.cooks"])(
    "instagram %s",
    (url) => expect(key(url).profileUrlNorm).toBe("instagram.com/olga.cooks"),
  );

  it.each(["https://www.tiktok.com/@Olga.Cooks", "tiktok.com/@olga.cooks/video/123?lang=uk"])("tiktok %s", (url) =>
    expect(key(url).profileUrlNorm).toBe("tiktok.com/@olga.cooks"),
  );

  it("prefers the handle column over the handle in the link", () => {
    expect(key("t.me/olga_channel", "@olga").handleNorm).toBe("olga");
  });
});

describe("normalizeProfile: errors are explained, not thrown", () => {
  it.each([
    [{ profileUrl: "" }, "profile_url", "немає посилання"],
    [{ profileUrl: "https://example.com/olga" }, "profile_url", "не схоже на профіль"],
    [{ profileUrl: "https://www.instagram.com/p/Cx123/" }, "profile_url", "не на профіль"],
    [{ profileUrl: "https://youtube.com/watch?v=abc" }, "profile_url", "не на профіль"],
    [{ profileUrl: "https://tiktok.com/olga" }, "profile_url", "не на профіль"],
    [{ profileUrl: "t.me/olga", platform: "youtube" as const }, "platform", "не збігається"],
    [{ profileUrl: "t.me/+AbCdEf" }, "handle", "немає ніка"],
    [{ profileUrl: "t.me/olga", handle: "olga cooks!" }, "handle", "недопустимі"],
  ])("%j", (input, field, msg) => {
    const r = normalizeProfile(input);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.field).toBe(field);
      expect(r.error.message).toContain(msg);
    }
  });

  it("accepts a private invite link when a handle is given", () => {
    const v = key("https://t.me/+AbCdEf", "olga");
    expect(v.profileUrlNorm).toBe("t.me/+AbCdEf");
  });
});
