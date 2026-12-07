CREATE TABLE "growth_settings" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"weekly" jsonb DEFAULT '{"on":false,"channels":["instagram","facebook"],"days":[2,4],"time":"12:30","link":null}'::jsonb NOT NULL,
	"last_week" date,
	"rotation" integer DEFAULT 0 NOT NULL,
	"form_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "growth_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "market_studies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"sector" text NOT NULL,
	"osm_tag" text,
	"area" text NOT NULL,
	"area_level" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"counts" jsonb,
	"error_code" text,
	"requested_by" uuid,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_studies_status_check" CHECK ("market_studies"."status" in ('queued', 'running', 'done', 'failed')),
	CONSTRAINT "market_studies_level_check" CHECK ("market_studies"."area_level" in ('comune', 'provincia', 'regione')),
	CONSTRAINT "market_studies_area_check" CHECK (length("market_studies"."area") between 2 and 80)
);
--> statement-breakpoint
ALTER TABLE "market_studies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "referral_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_codes_code_check" CHECK ("referral_codes"."code" ~ '^[A-Z0-9-]{4,40}$')
);
--> statement-breakpoint
ALTER TABLE "referral_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "referrals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"referrer_contact_id" uuid NOT NULL,
	"referred_contact_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"earned_at" timestamp with time zone,
	"given_at" timestamp with time zone,
	"given_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referrals_status_check" CHECK ("referrals"."status" in ('pending', 'earned', 'given')),
	CONSTRAINT "referrals_not_self_check" CHECK ("referrals"."referrer_contact_id" <> "referrals"."referred_contact_id")
);
--> statement-breakpoint
ALTER TABLE "referrals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "growth_settings" ADD CONSTRAINT "growth_settings_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_studies" ADD CONSTRAINT "market_studies_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_studies" ADD CONSTRAINT "market_studies_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referrer_contact_id_contacts_id_fk" FOREIGN KEY ("referrer_contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referred_contact_id_contacts_id_fk" FOREIGN KEY ("referred_contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_given_by_users_id_fk" FOREIGN KEY ("given_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "market_studies_account_idx" ON "market_studies" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX "market_studies_queue_idx" ON "market_studies" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_codes_code_idx" ON "referral_codes" USING btree ("account_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_codes_contact_idx" ON "referral_codes" USING btree ("account_id","contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "referrals_referred_idx" ON "referrals" USING btree ("account_id","referred_contact_id");--> statement-breakpoint
CREATE INDEX "referrals_status_idx" ON "referrals" USING btree ("status");--> statement-breakpoint
CREATE POLICY "social_posts_mail_insert" ON "social_posts" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("social_posts"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "growth_settings_select" ON "growth_settings" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("growth_settings"."account_id" in (select public.permitted_account_ids('settings', 'view')));--> statement-breakpoint
CREATE POLICY "growth_settings_insert" ON "growth_settings" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("growth_settings"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "growth_settings_update" ON "growth_settings" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("growth_settings"."account_id" in (select public.permitted_account_ids('settings', 'edit'))) WITH CHECK ("growth_settings"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "growth_settings_delete" ON "growth_settings" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("growth_settings"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "growth_settings_mail_select" ON "growth_settings" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("growth_settings"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "growth_settings_mail_update" ON "growth_settings" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("growth_settings"."account_id" = (select public.mail_account_id())) WITH CHECK ("growth_settings"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "market_studies_select" ON "market_studies" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("market_studies"."account_id" in (select public.permitted_account_ids('settings', 'view')));--> statement-breakpoint
CREATE POLICY "market_studies_insert" ON "market_studies" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("market_studies"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "market_studies_update" ON "market_studies" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("market_studies"."account_id" in (select public.permitted_account_ids('settings', 'edit'))) WITH CHECK ("market_studies"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "market_studies_delete" ON "market_studies" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("market_studies"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "market_studies_mail_select" ON "market_studies" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("market_studies"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "market_studies_mail_update" ON "market_studies" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("market_studies"."account_id" = (select public.mail_account_id())) WITH CHECK ("market_studies"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "referral_codes_select" ON "referral_codes" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("referral_codes"."account_id" in (select public.permitted_account_ids('contacts', 'view')));--> statement-breakpoint
CREATE POLICY "referral_codes_insert" ON "referral_codes" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("referral_codes"."account_id" in (select public.permitted_account_ids('contacts', 'edit')));--> statement-breakpoint
CREATE POLICY "referral_codes_update" ON "referral_codes" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("referral_codes"."account_id" in (select public.permitted_account_ids('contacts', 'edit'))) WITH CHECK ("referral_codes"."account_id" in (select public.permitted_account_ids('contacts', 'edit')));--> statement-breakpoint
CREATE POLICY "referral_codes_delete" ON "referral_codes" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("referral_codes"."account_id" in (select public.permitted_account_ids('contacts', 'edit')));--> statement-breakpoint
CREATE POLICY "referral_codes_mail_select" ON "referral_codes" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("referral_codes"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "referrals_select" ON "referrals" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("referrals"."account_id" in (select public.permitted_account_ids('contacts', 'view')));--> statement-breakpoint
CREATE POLICY "referrals_insert" ON "referrals" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("referrals"."account_id" in (select public.permitted_account_ids('contacts', 'edit')));--> statement-breakpoint
CREATE POLICY "referrals_update" ON "referrals" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("referrals"."account_id" in (select public.permitted_account_ids('contacts', 'edit'))) WITH CHECK ("referrals"."account_id" in (select public.permitted_account_ids('contacts', 'edit')));--> statement-breakpoint
CREATE POLICY "referrals_delete" ON "referrals" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("referrals"."account_id" in (select public.permitted_account_ids('contacts', 'edit')));--> statement-breakpoint
CREATE POLICY "referrals_mail_select" ON "referrals" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("referrals"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "referrals_mail_insert" ON "referrals" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("referrals"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "referrals_mail_update" ON "referrals" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("referrals"."account_id" = (select public.mail_account_id())) WITH CHECK ("referrals"."account_id" = (select public.mail_account_id()));