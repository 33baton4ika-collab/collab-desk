CREATE TYPE "public"."payment_status" AS ENUM('unpaid', 'prepaid', 'paid');--> statement-breakpoint
CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"blogger_id" uuid NOT NULL,
	"fee" integer,
	"payment" "payment_status" DEFAULT 'unpaid' NOT NULL,
	"integration_url" text,
	"views" integer,
	"published_on" date,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_blogger_id_bloggers_id_fk" FOREIGN KEY ("blogger_id") REFERENCES "public"."bloggers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deals_blogger_uq" ON "deals" USING btree ("blogger_id");--> statement-breakpoint
CREATE INDEX "deals_ws_idx" ON "deals" USING btree ("workspace_id");