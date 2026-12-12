ALTER TABLE "workspaces" ADD COLUMN "created_ip_hash" text;--> statement-breakpoint
CREATE INDEX "workspaces_kind_seen_idx" ON "workspaces" USING btree ("kind","last_seen_at");--> statement-breakpoint
CREATE INDEX "workspaces_ip_created_idx" ON "workspaces" USING btree ("created_ip_hash","created_at");