ALTER TABLE "accounts" ADD COLUMN "stage_rules" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "stage" text DEFAULT 'lead' NOT NULL;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "stage_changed_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "stage" text DEFAULT 'lead' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "stage_changed_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "companies_account_stage_idx" ON "companies" USING btree ("account_id","stage");--> statement-breakpoint
CREATE INDEX "contacts_account_stage_idx" ON "contacts" USING btree ("account_id","stage");--> statement-breakpoint
ALTER TABLE "companies" ADD CONSTRAINT "companies_stage_check" CHECK ("companies"."stage" in ('subscriber','lead','mql','sql','opportunity','customer','loyal','other'));--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_stage_check" CHECK ("contacts"."stage" in ('subscriber','lead','mql','sql','opportunity','customer','loyal','other'));