import type { DB } from "@/db/client";
import {
  bloggerStats,
  bloggers,
  emailEvents,
  followupTasks,
  messageChecks,
  messages,
  statusHistory,
  templates,
} from "@/db/schema";
import type { DemoData } from "./generate";

const CHUNK = 500;

async function insertChunked<T>(rows: T[], insert: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += CHUNK) await insert(rows.slice(i, i + CHUNK));
}

/** Insert generated demo data into a workspace in one transaction (all-or-nothing). */
export async function insertDemo(db: DB, data: DemoData) {
  await db.transaction(async (tx) => {
    await insertChunked(data.templates, (c) => tx.insert(templates).values(c));
    await insertChunked(data.bloggers, (c) => tx.insert(bloggers).values(c));
    await insertChunked(data.stats, (c) => tx.insert(bloggerStats).values(c));
    await insertChunked(data.history, (c) => tx.insert(statusHistory).values(c));
    await insertChunked(data.messages, (c) => tx.insert(messages).values(c));
    await insertChunked(data.checks, (c) => tx.insert(messageChecks).values(c));
    await insertChunked(data.events, (c) => tx.insert(emailEvents).values(c));
    await insertChunked(data.followups, (c) => tx.insert(followupTasks).values(c));
  });
}
