import { describe, expect, it } from "vitest";
import { channelHref, channelsFor, textFor } from "@/lib/messages/channels";

const base = { platform: "instagram" as const, profileUrl: "https://instagram.com/olga", email: "olga@mail.dev", contactOther: null };

describe("channelsFor", () => {
  it("email first, then the platform DM", () => {
    expect(channelsFor(base).map((c) => `${c.key}:${c.kind}`)).toEqual(["email:email", "dm:instagram"]);
  });
  it("a Telegram @handle in 'other contact' becomes a Telegram DM; a URL opens; anything else is copied", () => {
    expect(channelsFor({ ...base, contactOther: "@olga_manager" })[2]).toMatchObject({ kind: "telegram", open: "https://t.me/olga_manager" });
    expect(channelsFor({ ...base, contactOther: "https://forms.dev/olga" })[2]).toMatchObject({ kind: "link", open: "https://forms.dev/olga" });
    expect(channelsFor({ ...base, contactOther: "+380 50 000 00 00" })[2]).toMatchObject({ open: null, address: "+380 50 000 00 00" });
  });
  it("no email → no email channel; YouTube has no DMs, only the channel page", () => {
    const yt = channelsFor({ ...base, platform: "youtube", email: null, profileUrl: "https://youtube.com/@olga" });
    expect(yt).toHaveLength(1);
    expect(yt[0]).toMatchObject({ kind: "youtube", limit: null });
  });
});

describe("textFor / channelHref", () => {
  const m = { subject: "Ідея для матеріалу", body: "Вітаю, Олено!\n\n" + "Абзац. ".repeat(90) + "\n\n" + "Другий абзац.\n\nГарного дня!" };
  it("email keeps the full letter and opens a ready mailto with subject and body", () => {
    const [email] = channelsFor(base);
    expect(textFor(email, m)).toBe(m.body);
    const href = channelHref(email, m)!;
    expect(href.startsWith("mailto:olga@mail.dev?subject=")).toBe(true);
    expect(decodeURIComponent(href.split("body=")[1])).toBe(m.body);
  });
  it("Instagram DM fits 1000 characters by whole paragraphs and keeps the sign-off", () => {
    const dm = channelsFor(base)[1];
    const t = textFor(dm, m);
    expect(t.length).toBeLessThanOrEqual(1000);
    expect(t.endsWith("Гарного дня!")).toBe(true);
    expect(t).not.toContain("Ідея для матеріалу");
  });
  it("short letters go to DMs unchanged", () => {
    const dm = channelsFor(base)[1];
    expect(textFor(dm, { subject: "s", body: "Коротко." })).toBe("Коротко.");
  });
});

describe("stage scripts", () => {
  it("later stages get a ready text with the name and no template placeholders; early stages use template letters", async () => {
    const { stageScript } = await import("@/lib/messages/stage-scripts");
    for (const s of ["replied", "agreed", "published", "no_response", "declined"] as const) {
      const t = stageScript(s, "Наталія Демченко", "«Тиша»", "Ліна")!;
      expect(t.body).toContain("Наталія");
      expect(t.body).not.toMatch(/\{\w+\}/);
    }
    expect(stageScript("new", "Наталія")).toBeNull();
    expect(stageScript("sent", "Наталія")).toBeNull();
  });
});
