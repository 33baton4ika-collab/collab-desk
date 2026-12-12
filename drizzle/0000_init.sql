CREATE TYPE "public"."actor" AS ENUM('user', 'system', 'webhook', 'bot');--> statement-breakpoint
CREATE TYPE "public"."blogger_status" AS ENUM('new', 'message_ready', 'sent', 'opened', 'replied', 'agreed', 'published', 'declined', 'no_response');--> statement-breakpoint
CREATE TYPE "public"."check_name" AS ENUM('name_match', 'niche_match', 'placeholders', 'length', 'stoplist', 'ai_factcheck');--> statement-breakpoint
CREATE TYPE "public"."email_event_type" AS ENUM('sent', 'delivered', 'opened', 'clicked', 'bounced', 'complained');--> statement-breakpoint
CREATE TYPE "public"."followup_state" AS ENUM('pending', 'drafted', 'done', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."import_source" AS ENUM('csv', 'sheets', 'sample');--> statement-breakpoint
CREATE TYPE "public"."message_kind" AS ENUM('initial', 'followup_1', 'followup_2');--> statement-breakpoint
CREATE TYPE "public"."message_status" AS ENUM('draft', 'needs_review', 'approved', 'rejected', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."platform" AS ENUM('telegram', 'youtube', 'instagram', 'tiktok');--> statement-breakpoint
CREATE TYPE "public"."stats_source" AS ENUM('youtube_api', 'telegram_scrape', 'manual');--> statement-breakpoint
CREATE TYPE "public"."stats_status" AS ENUM('ok', 'failed');--> statement-breakpoint
CREATE TYPE "public"."template_variant" AS ENUM('A', 'B');--> statement-breakpoint
CREATE TYPE "public"."workspace_kind" AS ENUM('seed', 'demo', 'team');--> statement-breakpoint
CREATE TABLE "blogger_stats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"blogger_id" uuid NOT NULL,
	"source" "stats_source" NOT NULL,
	"status" "stats_status" NOT NULL,
	"subscribers" integer,
	"avg_views" integer,
	"posts_per_week" real,
	"recent_titles" jsonb,
	"error" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bloggers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"handle" text NOT NULL,
	"handle_norm" text NOT NULL,
	"platform" "platform" NOT NULL,
	"profile_url" text NOT NULL,
	"profile_url_norm" text NOT NULL,
	"niche" text,
	"email" text,
	"contact_other" text,
	"notes" text,
	"status" "blogger_status" DEFAULT 'new' NOT NULL,
	"is_synthetic" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid,
	"provider_event_id" text NOT NULL,
	"type" "email_event_type" NOT NULL,
	"payload" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_events_provider_event_id_unique" UNIQUE("provider_event_id")
);
--> statement-breakpoint
CREATE TABLE "followup_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"blogger_id" uuid NOT NULL,
	"step" smallint NOT NULL,
	"due_date" date NOT NULL,
	"state" "followup_state" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"source" "import_source" NOT NULL,
	"total" integer NOT NULL,
	"created" integer NOT NULL,
	"duplicates" integer NOT NULL,
	"row_errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job" text NOT NULL,
	"workspace_id" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"ok" boolean,
	"stats" jsonb,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "message_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"check" "check_name" NOT NULL,
	"passed" boolean NOT NULL,
	"detail" text,
	"raw" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"blogger_id" uuid NOT NULL,
	"template_id" uuid,
	"variant" "template_variant" NOT NULL,
	"kind" "message_kind" NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"ai_part" text,
	"model" text,
	"status" "message_status" DEFAULT 'draft' NOT NULL,
	"review_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approved_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"send_weekday" smallint,
	"send_hour" smallint,
	"provider_id" text,
	"opened_at" timestamp with time zone,
	"clicked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"blogger_id" uuid NOT NULL,
	"from_status" "blogger_status",
	"to_status" "blogger_status" NOT NULL,
	"actor" "actor" NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"link_token" text NOT NULL,
	"chat_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_links_link_token_unique" UNIQUE("link_token")
);
--> statement-breakpoint
CREATE TABLE "templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "message_kind" NOT NULL,
	"variant" "template_variant" NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "workspace_kind" NOT NULL,
	"name" text NOT NULL,
	"settings" jsonb DEFAULT '{"followupAfterDays":5,"maxFollowups":2,"stoplist":[],"minLength":250,"maxLength":1500}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "blogger_stats" ADD CONSTRAINT "blogger_stats_blogger_id_bloggers_id_fk" FOREIGN KEY ("blogger_id") REFERENCES "public"."bloggers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bloggers" ADD CONSTRAINT "bloggers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "followup_tasks" ADD CONSTRAINT "followup_tasks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "followup_tasks" ADD CONSTRAINT "followup_tasks_blogger_id_bloggers_id_fk" FOREIGN KEY ("blogger_id") REFERENCES "public"."bloggers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_runs" ADD CONSTRAINT "job_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_checks" ADD CONSTRAINT "message_checks_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_blogger_id_bloggers_id_fk" FOREIGN KEY ("blogger_id") REFERENCES "public"."bloggers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_template_id_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "status_history" ADD CONSTRAINT "status_history_blogger_id_bloggers_id_fk" FOREIGN KEY ("blogger_id") REFERENCES "public"."bloggers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "templates" ADD CONSTRAINT "templates_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blogger_stats_blogger_idx" ON "blogger_stats" USING btree ("blogger_id","fetched_at");--> statement-breakpoint
CREATE UNIQUE INDEX "bloggers_ws_platform_url_uq" ON "bloggers" USING btree ("workspace_id","platform","profile_url_norm");--> statement-breakpoint
CREATE UNIQUE INDEX "bloggers_ws_platform_handle_uq" ON "bloggers" USING btree ("workspace_id","platform","handle_norm");--> statement-breakpoint
CREATE INDEX "bloggers_ws_status_idx" ON "bloggers" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "followup_tasks_blogger_step_uq" ON "followup_tasks" USING btree ("blogger_id","step");--> statement-breakpoint
CREATE INDEX "followup_tasks_ws_due_idx" ON "followup_tasks" USING btree ("workspace_id","due_date");--> statement-breakpoint
CREATE INDEX "job_runs_job_idx" ON "job_runs" USING btree ("job","started_at");--> statement-breakpoint
CREATE INDEX "message_checks_msg_idx" ON "message_checks" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "messages_ws_status_idx" ON "messages" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "messages_blogger_idx" ON "messages" USING btree ("blogger_id");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_provider_uq" ON "messages" USING btree ("provider_id") WHERE "messages"."provider_id" is not null;--> statement-breakpoint
CREATE INDEX "status_history_blogger_idx" ON "status_history" USING btree ("blogger_id","at");