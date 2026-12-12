import { describe, expect, it, vi } from "vitest";
import { fetchSheet, parseSheetUrl } from "@/lib/import/sheets";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
const URL_GID = `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=42`;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("parseSheetUrl", () => {
  it("extracts id and gid", () => {
    expect(parseSheetUrl(URL_GID)).toEqual({ spreadsheetId: ID, gid: "42" });
    expect(parseSheetUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit`)).toEqual({ spreadsheetId: ID, gid: null });
  });
  it.each(["https://example.com/x", "not a url", "https://docs.google.com/document/d/abc/edit"])("rejects %s", (u) =>
    expect(parseSheetUrl(u)).toBeNull(),
  );
});

describe("fetchSheet via Sheets API", () => {
  it("picks the tab from gid and maps the values", async () => {
    const f = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ sheets: [{ properties: { sheetId: 0, title: "Old" } }, { properties: { sheetId: 42, title: "Блогери" } }] }))
      .mockResolvedValueOnce(json({ values: [["Ім'я", "Посилання"], ["Оля", "t.me/olga"]] }));

    const r = await fetchSheet(URL_GID, { apiKey: "k", fetchImpl: f });
    expect(r.ok && r.via).toBe("sheets_api");
    expect(r.ok && r.table.rows[0].data).toEqual({ name: "Оля", profile_url: "t.me/olga" });
    expect(String(f.mock.calls[1][0])).toContain(encodeURIComponent("'Блогери'"));
  });

  it("explains how to share a private sheet", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ error: {} }, 403));
    const r = await fetchSheet(URL_GID, { apiKey: "k", fetchImpl: f });
    expect(!r.ok && r.error).toContain("Усі, хто має посилання");
  });

  it("a key that may not call the Sheets API is not mistaken for a private sheet: falls back to CSV and says why", async () => {
    const f = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 403, message: "Permission denied on the service.", status: "PERMISSION_DENIED" } }), { status: 403 }))
      .mockResolvedValueOnce(new Response("name,link\nОля,t.me/olga\n", { headers: { "content-type": "text/csv" } }));
    const r = await fetchSheet(URL_GID, { apiKey: "k", fetchImpl: f });
    expect(r.ok && r.via).toBe("csv_export");
    expect(r.ok && r.note).toContain("Google Sheets API");
  });

  it("a real 'no access' answer still asks to share the sheet", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 403, message: "The caller does not have permission" } }), { status: 403 }));
    const r = await fetchSheet(URL_GID, { apiKey: "k", fetchImpl: f });
    expect(!r.ok && r.error).toContain("Усі, хто має посилання");
  });

  it("turns network failures into a readable error", async () => {
    const f = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError("fetch failed"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await fetchSheet(URL_GID, { apiKey: "k", fetchImpl: f });
    expect(!r.ok && r.error).toContain("не вдалося зв'язатися з Google");
  });
});

describe("fetchSheet via public CSV export (no API key)", () => {
  it("reads CSV and says which path was used", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("name,link\nОля,t.me/olga\n", { headers: { "content-type": "text/csv; charset=utf-8" } }),
    );
    const r = await fetchSheet(URL_GID, { apiKey: "", fetchImpl: f });
    expect(r.ok && r.via).toBe("csv_export");
    expect(String(f.mock.calls[0][0])).toContain("export?format=csv&gid=42");
  });

  it("detects the sign-in page of a private sheet", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } }));
    const r = await fetchSheet(URL_GID, { apiKey: "", fetchImpl: f });
    expect(r.ok).toBe(false);
  });
});
