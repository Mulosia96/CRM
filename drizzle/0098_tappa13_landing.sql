CREATE TABLE "landing_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"draft" jsonb NOT NULL,
	"published" jsonb,
	"published_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "landing_pages_status_check" CHECK ("landing_pages"."status" in ('draft','published','off')),
	CONSTRAINT "landing_pages_slug_check" CHECK ("landing_pages"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length("landing_pages"."slug") <= 60)
);
--> statement-breakpoint
ALTER TABLE "landing_pages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "page_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "page_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "page_visits" (
	"account_id" uuid NOT NULL,
	"page_id" uuid NOT NULL,
	"day" date NOT NULL,
	"source" text NOT NULL,
	"visits" integer DEFAULT 0 NOT NULL,
	"people" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "page_visits_page_id_day_source_pk" PRIMARY KEY("page_id","day","source"),
	CONSTRAINT "page_visits_source_check" CHECK ("page_visits"."source" in ('campaign','social','qr','other'))
);
--> statement-breakpoint
ALTER TABLE "page_visits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_messages" DROP CONSTRAINT "email_messages_kind_check";--> statement-breakpoint
ALTER TABLE "forms" DROP CONSTRAINT "forms_fields_check";--> statement-breakpoint
ALTER TABLE "forms" ALTER COLUMN "fields" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "public_slug" text;--> statement-breakpoint
ALTER TABLE "forms" ADD COLUMN "items" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "forms" ADD COLUMN "actions" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "forms" ADD COLUMN "privacy_url" text;--> statement-breakpoint
ALTER TABLE "forms" ADD COLUMN "spam_blocked" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "landing_pages" ADD CONSTRAINT "landing_pages_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "landing_pages" ADD CONSTRAINT "landing_pages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_templates" ADD CONSTRAINT "page_templates_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_visits" ADD CONSTRAINT "page_visits_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_visits" ADD CONSTRAINT "page_visits_page_id_landing_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."landing_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "landing_pages_slug_idx" ON "landing_pages" USING btree ("account_id","slug");--> statement-breakpoint
CREATE INDEX "page_templates_account_idx" ON "page_templates" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "page_visits_account_idx" ON "page_visits" USING btree ("account_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_public_slug_idx" ON "accounts" USING btree ("public_slug");--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_kind_check" CHECK ("email_messages"."kind" in ('campaign','single','confirm','test','system','automation','quote','form'));--> statement-breakpoint
-- Choice 3A: today's forms become new forms with the same fields (same id, same pasted code).
UPDATE "forms" f SET "items" = (
  select jsonb_agg(jsonb_build_object('key', k, 'label', case k when 'name' then 'Nome e cognome' when 'email' then 'Email' when 'phone' then 'Telefono' else 'Messaggio' end, 'required', false) order by o)
  from unnest(f."fields") with ordinality as x(k, o)
);--> statement-breakpoint
-- The tag and the list of today's forms stay in their columns; the final message stays the same.
ALTER TABLE "forms" ADD CONSTRAINT "forms_items_check" CHECK (jsonb_typeof("forms"."items") = 'array' and jsonb_array_length("forms"."items") between 1 and 20);--> statement-breakpoint
CREATE POLICY "custom_field_defs_site_select" ON "custom_field_defs" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("custom_field_defs"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "deals_mail_insert" ON "deals" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("deals"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "landing_pages_select" ON "landing_pages" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("landing_pages"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "landing_pages_insert" ON "landing_pages" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("landing_pages"."account_id" in (select public.permitted_account_ids('sites', 'edit')));--> statement-breakpoint
CREATE POLICY "landing_pages_update" ON "landing_pages" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("landing_pages"."account_id" in (select public.permitted_account_ids('sites', 'edit'))) WITH CHECK ("landing_pages"."account_id" in (select public.permitted_account_ids('sites', 'edit')));--> statement-breakpoint
CREATE POLICY "landing_pages_delete" ON "landing_pages" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("landing_pages"."account_id" in (select public.permitted_account_ids('sites', 'edit')));--> statement-breakpoint
CREATE POLICY "landing_pages_site_select" ON "landing_pages" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("landing_pages"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "page_templates_select" ON "page_templates" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("page_templates"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "page_templates_insert" ON "page_templates" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("page_templates"."account_id" in (select public.permitted_account_ids('sites', 'edit')));--> statement-breakpoint
CREATE POLICY "page_templates_update" ON "page_templates" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("page_templates"."account_id" in (select public.permitted_account_ids('sites', 'edit'))) WITH CHECK ("page_templates"."account_id" in (select public.permitted_account_ids('sites', 'edit')));--> statement-breakpoint
CREATE POLICY "page_templates_delete" ON "page_templates" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("page_templates"."account_id" in (select public.permitted_account_ids('sites', 'edit')));--> statement-breakpoint
CREATE POLICY "page_visits_select" ON "page_visits" AS PERMISSIVE FOR SELECT TO "authenticated" USING (("page_visits"."account_id" in (select public.permitted_account_ids('sites', 'view')) or "page_visits"."account_id" in (select public.permitted_account_ids('reports', 'view'))));--> statement-breakpoint
CREATE POLICY "page_visits_insert" ON "page_visits" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("page_visits"."account_id" in (select public.permitted_account_ids('sites', 'edit')));--> statement-breakpoint
CREATE POLICY "page_visits_update" ON "page_visits" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("page_visits"."account_id" in (select public.permitted_account_ids('sites', 'edit'))) WITH CHECK ("page_visits"."account_id" in (select public.permitted_account_ids('sites', 'edit')));--> statement-breakpoint
CREATE POLICY "page_visits_delete" ON "page_visits" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("page_visits"."account_id" in (select public.permitted_account_ids('sites', 'edit')));--> statement-breakpoint
CREATE POLICY "page_visits_site_select" ON "page_visits" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("page_visits"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "page_visits_site_insert" ON "page_visits" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("page_visits"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "page_visits_site_update" ON "page_visits" AS PERMISSIVE FOR UPDATE TO "crm_site" USING ("page_visits"."account_id" = (select public.site_account_id())) WITH CHECK ("page_visits"."account_id" = (select public.site_account_id()));