DROP INDEX "reports_status_idx";--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "priority" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "moderation_hold" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "reports_open_pair_uq" ON "reports" USING btree ("reporter_id","reported_id") WHERE status IN ('open', 'in_review');--> statement-breakpoint
CREATE INDEX "reports_status_idx" ON "reports" USING btree ("status","priority");