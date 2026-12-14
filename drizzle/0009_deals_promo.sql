ALTER TABLE "workspaces" ALTER COLUMN "settings" SET DEFAULT '{"followupAfterDays":5,"maxFollowups":2,"stoplist":[],"minLength":250,"maxLength":1500,"timezone":"Europe/Kyiv","hourlyRate":250,"bloggersPerMonth":200}'::jsonb;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "promo_code" text;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "orders" integer;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "revenue" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "deals_ws_promo_uq" ON "deals" USING btree ("workspace_id","promo_code");