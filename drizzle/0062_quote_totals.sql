ALTER TABLE "quotes" ADD COLUMN "taxable_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "total_cents" integer DEFAULT 0 NOT NULL;