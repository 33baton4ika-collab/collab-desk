import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ---------- enums ----------

export const workspaceKind = pgEnum("workspace_kind", ["seed", "demo", "team"]);

export const platform = pgEnum("platform", ["telegram", "youtube", "instagram", "tiktok"]);
export const PLATFORMS = platform.enumValues;
export type Platform = (typeof PLATFORMS)[number];

export const bloggerStatus = pgEnum("blogger_status", [
  "new",
  "message_ready",
  "sent",
  "opened",
  "replied",
  "agreed",
  "published",
  "declined",
  "no_response",
]);
export type BloggerStatus = (typeof bloggerStatus.enumValues)[number];

export const statsSource = pgEnum("stats_source", ["youtube_api", "telegram_scrape", "manual"]);
export const statsStatus = pgEnum("stats_status", ["ok", "failed"]);
export const actor = pgEnum("actor", ["user", "system", "webhook", "bot"]);
export const importSource = pgEnum("import_source", ["csv", "sheets", "sample"]);
export const messageKind = pgEnum("message_kind", ["initial", "followup_1", "followup_2"]);
export const templateVariant = pgEnum("template_variant", ["A", "B"]);
export const messageStatus = pgEnum("message_status", [
  "draft",
  "needs_review",
  "approved",
  "rejected",
  "sent",
  "failed",
]);
export const checkName = pgEnum("check_name", [
  "name_match",
  "niche_match",
  "placeholders",
  "length",
  "stoplist",
  "ai_factcheck",
]);
export const emailEventType = pgEnum("email_event_type", [
  "sent",
  "delivered",
  "opened",
  "clicked",
  "bounced",
  "complained",
]);
export const followupState = pgEnum("followup_state", ["pending", "drafted", "done", "skipped"]);

// ---------- helpers ----------

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const workspaceRef = () =>
  uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" });

export type WorkspaceSettings = {
  followupAfterDays: number;
  maxFollowups: number;
  stoplist: string[];
  minLength: number;
  maxLength: number;
  /** IANA timezone used for send weekday/hour analytics and the daily follow-up queue */
  timezone: string;
  /** Cost of a marketer's hour, UAH: turns saved hours into money. Optional in stored rows (older workspaces). */
  hourlyRate?: number;
  /** How many bloggers the team contacts per month: the volume the savings are counted for. */
  bloggersPerMonth?: number;
};

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  followupAfterDays: 5,
  maxFollowups: 2,
  stoplist: [],
  minLength: 250,
  maxLength: 1500,
  timezone: "Europe/Kyiv",
  hourlyRate: 250,
  bloggersPerMonth: 200,
};

// ---------- tables ----------

export const workspaces = pgTable(
  "workspaces",
  {
    id: id(),
    kind: workspaceKind("kind").notNull(),
    name: text("name").notNull(),
    settings: jsonb("settings").$type<WorkspaceSettings>().notNull().default(DEFAULT_WORKSPACE_SETTINGS),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    /** Salted SHA-256 of the creator's IP, for the per-IP sandbox limit. Never the raw IP. */
    createdIpHash: text("created_ip_hash"),
  },
  (t) => [
    index("workspaces_kind_seen_idx").on(t.kind, t.lastSeenAt),
    index("workspaces_ip_created_idx").on(t.createdIpHash, t.createdAt),
  ],
);

export const bloggers = pgTable(
  "bloggers",
  {
    id: id(),
    workspaceId: workspaceRef(),
    name: text("name").notNull(),
    handle: text("handle").notNull(),
    handleNorm: text("handle_norm").notNull(),
    platform: platform("platform").notNull(),
    profileUrl: text("profile_url").notNull(),
    profileUrlNorm: text("profile_url_norm").notNull(),
    niche: text("niche"),
    email: text("email"),
    contactOther: text("contact_other"),
    notes: text("notes"),
    status: bloggerStatus("status").notNull().default("new"),
    isSynthetic: boolean("is_synthetic").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("bloggers_ws_platform_url_uq").on(t.workspaceId, t.platform, t.profileUrlNorm),
    uniqueIndex("bloggers_ws_platform_handle_uq").on(t.workspaceId, t.platform, t.handleNorm),
    index("bloggers_ws_status_idx").on(t.workspaceId, t.status),
  ],
);

export const bloggerStats = pgTable(
  "blogger_stats",
  {
    id: id(),
    bloggerId: uuid("blogger_id")
      .notNull()
      .references(() => bloggers.id, { onDelete: "cascade" }),
    source: statsSource("source").notNull(),
    status: statsStatus("status").notNull(),
    subscribers: integer("subscribers"),
    avgViews: integer("avg_views"),
    postsPerWeek: real("posts_per_week"),
    recentTitles: jsonb("recent_titles").$type<string[]>(),
    error: text("error"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("blogger_stats_blogger_idx").on(t.bloggerId, t.fetchedAt)],
);

/** CRM-style log: what was said after each contact with a blogger, and the agreed next step. */
export const CONTACT_CHANNELS = ["email", "telegram", "instagram", "tiktok", "youtube", "call", "meeting", "other"] as const;
export const contactChannel = pgEnum("contact_channel", CONTACT_CHANNELS);

export const contactLog = pgTable(
  "contact_log",
  {
    id: id(),
    bloggerId: uuid("blogger_id")
      .notNull()
      .references(() => bloggers.id, { onDelete: "cascade" }),
    channel: contactChannel("channel").notNull(),
    summary: text("summary").notNull(),
    nextStep: text("next_step"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("contact_log_blogger_idx").on(t.bloggerId, t.at)],
);

export const statusHistory = pgTable(
  "status_history",
  {
    id: id(),
    bloggerId: uuid("blogger_id")
      .notNull()
      .references(() => bloggers.id, { onDelete: "cascade" }),
    fromStatus: bloggerStatus("from_status"),
    toStatus: bloggerStatus("to_status").notNull(),
    actor: actor("actor").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("status_history_blogger_idx").on(t.bloggerId, t.at)],
);

export const PAYMENT_STATUSES = ["unpaid", "prepaid", "paid"] as const;
export const paymentStatus = pgEnum("payment_status", PAYMENT_STATUSES);
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * The money side of a collaboration: one deal per blogger. Fee in whole hryvnias.
 * Views, the link and promo-code sales are filled in once the integration is out; cost per 1000 views,
 * profit and payback are derived, never stored.
 */
export const deals = pgTable(
  "deals",
  {
    id: id(),
    workspaceId: workspaceRef(),
    bloggerId: uuid("blogger_id")
      .notNull()
      .references(() => bloggers.id, { onDelete: "cascade" }),
    fee: integer("fee"),
    payment: paymentStatus("payment").notNull().default("unpaid"),
    integrationUrl: text("integration_url"),
    views: integer("views"),
    /** The blogger's own promo code: sales that use it are this integration's result. */
    promoCode: text("promo_code"),
    /** Orders and revenue with the promo code, UAH, copied from the shop's report. */
    orders: integer("orders"),
    revenue: integer("revenue"),
    publishedOn: date("published_on"),
    note: text("note"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("deals_blogger_uq").on(t.bloggerId),
    index("deals_ws_idx").on(t.workspaceId),
    uniqueIndex("deals_ws_promo_uq").on(t.workspaceId, t.promoCode),
  ],
);

export type ImportRowError = { row: number; field?: string; message: string; kind?: "error" | "duplicate" };

export const importBatches = pgTable("import_batches", {
  id: id(),
  workspaceId: workspaceRef(),
  source: importSource("source").notNull(),
  total: integer("total").notNull(),
  created: integer("created").notNull(),
  duplicates: integer("duplicates").notNull(),
  rowErrors: jsonb("row_errors").$type<ImportRowError[]>().notNull().default([]),
  createdAt: createdAt(),
});

export const templates = pgTable("templates", {
  id: id(),
  workspaceId: workspaceRef(),
  name: text("name").notNull(),
  kind: messageKind("kind").notNull(),
  variant: templateVariant("variant").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export type ReviewReason = { check: (typeof checkName.enumValues)[number]; message: string };

export const messages = pgTable(
  "messages",
  {
    id: id(),
    workspaceId: workspaceRef(),
    bloggerId: uuid("blogger_id")
      .notNull()
      .references(() => bloggers.id, { onDelete: "cascade" }),
    templateId: uuid("template_id").references(() => templates.id, { onDelete: "set null" }),
    variant: templateVariant("variant").notNull(),
    kind: messageKind("kind").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    aiPart: text("ai_part"),
    model: text("model"),
    status: messageStatus("status").notNull().default("draft"),
    reviewReasons: jsonb("review_reasons").$type<ReviewReason[]>().notNull().default([]),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    // weekday 0=Mon..6=Sun and hour in the workspace timezone, frozen at send time for analytics
    sendWeekday: smallint("send_weekday"),
    sendHour: smallint("send_hour"),
    providerId: text("provider_id"),
    /** Readable reason when sending failed (status "failed"). */
    sendError: text("send_error"),
    /** true: sent to a real inbox through the email provider; false: simulated (demo / synthetic blogger). */
    delivered: boolean("delivered_for_real"),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    clickedAt: timestamp("clicked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("messages_ws_status_idx").on(t.workspaceId, t.status),
    index("messages_blogger_idx").on(t.bloggerId),
    uniqueIndex("messages_provider_uq").on(t.providerId).where(sql`${t.providerId} is not null`),
  ],
);

export const messageChecks = pgTable(
  "message_checks",
  {
    id: id(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    check: checkName("check").notNull(),
    passed: boolean("passed").notNull(),
    detail: text("detail"),
    raw: jsonb("raw"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("message_checks_msg_idx").on(t.messageId)],
);

export const emailEvents = pgTable("email_events", {
  id: id(),
  messageId: uuid("message_id").references(() => messages.id, { onDelete: "cascade" }),
  providerEventId: text("provider_event_id").notNull().unique(),
  type: emailEventType("type").notNull(),
  payload: jsonb("payload"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

export const followupTasks = pgTable(
  "followup_tasks",
  {
    id: id(),
    workspaceId: workspaceRef(),
    bloggerId: uuid("blogger_id")
      .notNull()
      .references(() => bloggers.id, { onDelete: "cascade" }),
    step: smallint("step").notNull(),
    dueDate: date("due_date").notNull(),
    state: followupState("state").notNull().default("pending"),
    createdAt: createdAt(),
  },
  (t) => [
    // re-running the daily cron must not create duplicates
    uniqueIndex("followup_tasks_blogger_step_uq").on(t.bloggerId, t.step),
    index("followup_tasks_ws_due_idx").on(t.workspaceId, t.dueDate),
  ],
);

export const reports = pgTable("reports", {
  id: id(),
  workspaceId: workspaceRef(),
  weekStart: date("week_start").notNull(),
  content: jsonb("content").notNull(),
  createdAt: createdAt(),
});

export const jobRuns = pgTable(
  "job_runs",
  {
    id: id(),
    job: text("job").notNull(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    ok: boolean("ok"),
    stats: jsonb("stats"),
    error: text("error"),
  },
  (t) => [index("job_runs_job_idx").on(t.job, t.startedAt)],
);

export const telegramLinks = pgTable("telegram_links", {
  id: id(),
  workspaceId: workspaceRef(),
  linkToken: text("link_token").notNull().unique(),
  chatId: text("chat_id"),
  createdAt: createdAt(),
});
