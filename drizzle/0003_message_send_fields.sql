ALTER TABLE "messages" ADD COLUMN "send_error" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "delivered_for_real" boolean;