import { cookies } from "next/headers";
import { getDb } from "@/db/client";
import { bloggersCsv } from "@/lib/export/bloggers-csv";
import { WORKSPACE_COOKIE, resolveWorkspace } from "@/lib/workspace";

/** The visitor's own base as CSV (opens in Excel, imports into Google Sheets). */
export async function GET() {
  const db = await getDb();
  const ws = await resolveWorkspace(db, (await cookies()).get(WORKSPACE_COOKIE)?.value);
  if (!ws) return new Response("Сесію не знайдено: відкрийте сайт ще раз.", { status: 401, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(await bloggersCsv(db, ws.id), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="bloggers-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
