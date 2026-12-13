CREATE TYPE "public"."contact_channel" AS ENUM('email', 'telegram', 'instagram', 'tiktok', 'youtube', 'call', 'meeting', 'other');--> statement-breakpoint
CREATE TABLE "contact_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"blogger_id" uuid NOT NULL,
	"channel" "contact_channel" NOT NULL,
	"summary" text NOT NULL,
	"next_step" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact_log" ADD CONSTRAINT "contact_log_blogger_id_bloggers_id_fk" FOREIGN KEY ("blogger_id") REFERENCES "public"."bloggers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_log_blogger_idx" ON "contact_log" USING btree ("blogger_id","at");