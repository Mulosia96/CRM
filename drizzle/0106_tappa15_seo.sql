CREATE TABLE "seo_scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"site_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"trigger" text DEFAULT 'manual' NOT NULL,
	"requested_by" uuid,
	"error_code" text,
	"final_url" text,
	"score" integer,
	"by_group" jsonb,
	"checks" jsonb,
	"pages" jsonb,
	"page_speed" jsonb,
	"comparison" jsonb,
	"truncated" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_scans_status_check" CHECK ("seo_scans"."status" in ('queued', 'running', 'done', 'failed')),
	CONSTRAINT "seo_scans_trigger_check" CHECK ("seo_scans"."trigger" in ('manual', 'monthly')),
	CONSTRAINT "seo_scans_score_check" CHECK ("seo_scans"."score" is null or "seo_scans"."score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "seo_scans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "seo_sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"url" text NOT NULL,
	"host" text NOT NULL,
	"title" text,
	"company_id" uuid,
	"owner_user_id" uuid,
	"monthly" boolean DEFAULT true NOT NULL,
	"last_score" integer,
	"last_scanned_at" timestamp with time zone,
	"next_scan_on" date,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_sites_url_check" CHECK (length("seo_sites"."url") between 8 and 2000),
	CONSTRAINT "seo_sites_score_check" CHECK ("seo_sites"."last_score" is null or "seo_sites"."last_score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "seo_sites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "seo_scans" ADD CONSTRAINT "seo_scans_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_scans" ADD CONSTRAINT "seo_scans_site_id_seo_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."seo_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_scans" ADD CONSTRAINT "seo_scans_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_sites" ADD CONSTRAINT "seo_sites_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_sites" ADD CONSTRAINT "seo_sites_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_sites" ADD CONSTRAINT "seo_sites_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_sites" ADD CONSTRAINT "seo_sites_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seo_scans_site_idx" ON "seo_scans" USING btree ("account_id","site_id","created_at");--> statement-breakpoint
CREATE INDEX "seo_scans_queue_idx" ON "seo_scans" USING btree ("status","created_at") WHERE "seo_scans"."status" in ('queued', 'running');--> statement-breakpoint
CREATE UNIQUE INDEX "seo_sites_host_idx" ON "seo_sites" USING btree ("account_id","host");--> statement-breakpoint
CREATE INDEX "seo_sites_company_idx" ON "seo_sites" USING btree ("account_id","company_id");--> statement-breakpoint
CREATE INDEX "seo_sites_next_idx" ON "seo_sites" USING btree ("next_scan_on");--> statement-breakpoint
CREATE POLICY "seo_scans_select" ON "seo_scans" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("seo_scans"."account_id" in (select public.permitted_account_ids('seo', 'view')));--> statement-breakpoint
CREATE POLICY "seo_scans_insert" ON "seo_scans" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("seo_scans"."account_id" in (select public.permitted_account_ids('seo', 'edit')));--> statement-breakpoint
CREATE POLICY "seo_scans_update" ON "seo_scans" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("seo_scans"."account_id" in (select public.permitted_account_ids('seo', 'edit'))) WITH CHECK ("seo_scans"."account_id" in (select public.permitted_account_ids('seo', 'edit')));--> statement-breakpoint
CREATE POLICY "seo_scans_delete" ON "seo_scans" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("seo_scans"."account_id" in (select public.permitted_account_ids('seo', 'edit')));--> statement-breakpoint
CREATE POLICY "seo_scans_mail_select" ON "seo_scans" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("seo_scans"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "seo_scans_mail_insert" ON "seo_scans" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("seo_scans"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "seo_scans_mail_update" ON "seo_scans" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("seo_scans"."account_id" = (select public.mail_account_id())) WITH CHECK ("seo_scans"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "seo_sites_select" ON "seo_sites" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("seo_sites"."account_id" in (select public.permitted_account_ids('seo', 'view')));--> statement-breakpoint
CREATE POLICY "seo_sites_insert" ON "seo_sites" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("seo_sites"."account_id" in (select public.permitted_account_ids('seo', 'edit')));--> statement-breakpoint
CREATE POLICY "seo_sites_update" ON "seo_sites" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("seo_sites"."account_id" in (select public.permitted_account_ids('seo', 'edit'))) WITH CHECK ("seo_sites"."account_id" in (select public.permitted_account_ids('seo', 'edit')));--> statement-breakpoint
CREATE POLICY "seo_sites_delete" ON "seo_sites" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("seo_sites"."account_id" in (select public.permitted_account_ids('seo', 'edit')));--> statement-breakpoint
CREATE POLICY "seo_sites_mail_select" ON "seo_sites" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("seo_sites"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "seo_sites_mail_update" ON "seo_sites" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("seo_sites"."account_id" = (select public.mail_account_id())) WITH CHECK ("seo_sites"."account_id" = (select public.mail_account_id()));