import { randomUUID } from "node:crypto";
import type { DB } from "@/db/client";
import {
  bloggerStats,
  contactLog,
  bloggers,
  deals,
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

/**
 * The generator is deterministic, so two sandboxes would get identical primary keys and
 * provider ids. Give every copy fresh ids while keeping all references consistent.
 */
export function rekey(data: DemoData): DemoData {
  const map = new Map<string, string>();
  const id = (old: string | null | undefined) => {
    if (!old) return old;
    let v = map.get(old);
    if (!v) map.set(old, (v = randomUUID()));
    return v;
  };
  const suffix = randomUUID().slice(0, 8);
  const provider = (p: string | null | undefined) => (p ? `${p}_${suffix}` : p);
  return {
    templates: data.templates.map((t) => ({ ...t, id: id(t.id)! })),
    bloggers: data.bloggers.map((b) => ({ ...b, id: id(b.id)! })),
    stats: data.stats.map((s) => ({ ...s, id: id(s.id)!, bloggerId: id(s.bloggerId)! })),
    history: data.history.map((h) => ({ ...h, id: id(h.id)!, bloggerId: id(h.bloggerId)! })),
    messages: data.messages.map((m) => ({
      ...m, id: id(m.id)!, bloggerId: id(m.bloggerId)!, templateId: id(m.templateId), providerId: provider(m.providerId),
    })),
    checks: data.checks.map((c) => ({ ...c, messageId: id(c.messageId)! })),
    events: data.events.map((e) => ({ ...e, messageId: id(e.messageId), providerEventId: provider(e.providerEventId)! })),
    followups: data.followups.map((f) => ({ ...f, bloggerId: id(f.bloggerId)! })),
    contacts: data.contacts.map((c) => ({ ...c, id: id(c.id)!, bloggerId: id(c.bloggerId)! })),
    deals: data.deals.map((x) => ({ ...x, id: id(x.id)!, bloggerId: id(x.bloggerId)! })),
  };
}

/** Insert generated demo data in one transaction (all-or-nothing), with fresh ids. */
export async function insertDemo(db: DB, generated: DemoData) {
  const data = rekey(generated);
  await db.transaction(async (tx) => {
    await insertChunked(data.templates, (c) => tx.insert(templates).values(c));
    await insertChunked(data.bloggers, (c) => tx.insert(bloggers).values(c));
    await insertChunked(data.stats, (c) => tx.insert(bloggerStats).values(c));
    await insertChunked(data.history, (c) => tx.insert(statusHistory).values(c));
    await insertChunked(data.messages, (c) => tx.insert(messages).values(c));
    await insertChunked(data.checks, (c) => tx.insert(messageChecks).values(c));
    await insertChunked(data.events, (c) => tx.insert(emailEvents).values(c));
    await insertChunked(data.followups, (c) => tx.insert(followupTasks).values(c));
    await insertChunked(data.contacts, (c) => tx.insert(contactLog).values(c));
    await insertChunked(data.deals, (c) => tx.insert(deals).values(c));
  });
}
