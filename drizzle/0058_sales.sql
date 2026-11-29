CREATE TABLE "catalog_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"unit_price_cents" integer NOT NULL,
	"vat_rate" integer DEFAULT 22 NOT NULL,
	"vat_note" text,
	"unit" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_items_name_check" CHECK (length(trim("catalog_items"."name")) between 1 and 160),
	CONSTRAINT "catalog_items_price_check" CHECK ("catalog_items"."unit_price_cents" >= 0),
	CONSTRAINT "catalog_items_vat_check" CHECK ("catalog_items"."vat_rate" in (22,10,5,4,0))
);
--> statement-breakpoint
ALTER TABLE "catalog_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"pipeline_id" uuid NOT NULL,
	"stage_id" uuid NOT NULL,
	"title" text NOT NULL,
	"value_cents" integer DEFAULT 0 NOT NULL,
	"expected_close_on" date,
	"owner_user_id" uuid,
	"contact_id" uuid,
	"company_id" uuid,
	"lost_reason" text,
	"stage_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"won_at" timestamp with time zone,
	"lost_at" timestamp with time zone,
	"custom" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "deals_title_check" CHECK (length(trim("deals"."title")) between 1 and 160),
	CONSTRAINT "deals_value_check" CHECK ("deals"."value_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "deals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "quote_counters" (
	"account_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "quote_counters_account_id_year_pk" PRIMARY KEY("account_id","year")
);
--> statement-breakpoint
ALTER TABLE "quote_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "quote_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"quote_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"catalog_item_id" uuid,
	"name" text NOT NULL,
	"description" text,
	"quantity" numeric(12, 3) DEFAULT '1' NOT NULL,
	"unit" text,
	"unit_price_cents" integer NOT NULL,
	"discount_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"vat_rate" integer DEFAULT 22 NOT NULL,
	"vat_note" text,
	CONSTRAINT "quote_lines_quantity_check" CHECK ("quote_lines"."quantity" > 0),
	CONSTRAINT "quote_lines_price_check" CHECK ("quote_lines"."unit_price_cents" >= 0),
	CONSTRAINT "quote_lines_discount_check" CHECK ("quote_lines"."discount_percent" between 0 and 100),
	CONSTRAINT "quote_lines_vat_check" CHECK ("quote_lines"."vat_rate" in (22,10,5,4,0))
);
--> statement-breakpoint
ALTER TABLE "quote_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"deal_id" uuid,
	"contact_id" uuid,
	"company_id" uuid,
	"number" integer,
	"year" integer,
	"version" integer DEFAULT 1 NOT NULL,
	"previous_id" uuid,
	"status" text DEFAULT 'draft' NOT NULL,
	"title" text,
	"valid_until" date,
	"notes" text,
	"terms" text,
	"discount_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"snapshot" jsonb,
	"sent_at" timestamp with time zone,
	"answered_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "quotes_status_check" CHECK ("quotes"."status" in ('draft','sent','accepted','rejected','expired','cancelled','replaced')),
	CONSTRAINT "quotes_discount_check" CHECK ("quotes"."discount_percent" between 0 and 100),
	CONSTRAINT "quotes_number_check" CHECK (("quotes"."number" is null) = ("quotes"."year" is null))
);
--> statement-breakpoint
ALTER TABLE "quotes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"title" text NOT NULL,
	"due_on" date NOT NULL,
	"due_time" text,
	"assigned_user_id" uuid,
	"contact_id" uuid,
	"company_id" uuid,
	"deal_id" uuid,
	"automation_id" uuid,
	"done_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminders_title_check" CHECK (length(trim("reminders"."title")) between 1 and 200),
	CONSTRAINT "reminders_time_check" CHECK ("reminders"."due_time" is null or "reminders"."due_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
ALTER TABLE "reminders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sales_pipelines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_pipelines_name_check" CHECK (length(trim("sales_pipelines"."name")) between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "sales_pipelines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sales_stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"pipeline_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"kind" text DEFAULT 'open' NOT NULL,
	"probability" integer,
	CONSTRAINT "sales_stages_kind_check" CHECK ("sales_stages"."kind" in ('open','won','lost')),
	CONSTRAINT "sales_stages_name_check" CHECK (length(trim("sales_stages"."name")) between 1 and 60),
	CONSTRAINT "sales_stages_probability_check" CHECK ("sales_stages"."probability" is null or "sales_stages"."probability" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "sales_stages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_pipeline_id_sales_pipelines_id_fk" FOREIGN KEY ("pipeline_id") REFERENCES "public"."sales_pipelines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_stage_id_sales_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."sales_stages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_counters" ADD CONSTRAINT "quote_counters_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD CONSTRAINT "quote_lines_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD CONSTRAINT "quote_lines_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD CONSTRAINT "quote_lines_catalog_item_id_catalog_items_id_fk" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_previous_id_quotes_id_fk" FOREIGN KEY ("previous_id") REFERENCES "public"."quotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_assigned_user_id_users_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_pipelines" ADD CONSTRAINT "sales_pipelines_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_stages" ADD CONSTRAINT "sales_stages_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_stages" ADD CONSTRAINT "sales_stages_pipeline_id_sales_pipelines_id_fk" FOREIGN KEY ("pipeline_id") REFERENCES "public"."sales_pipelines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalog_items_account_idx" ON "catalog_items" USING btree ("account_id","name");--> statement-breakpoint
CREATE INDEX "deals_board_idx" ON "deals" USING btree ("account_id","pipeline_id","stage_id") WHERE "deals"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "deals_contact_idx" ON "deals" USING btree ("account_id","contact_id");--> statement-breakpoint
CREATE INDEX "deals_company_idx" ON "deals" USING btree ("account_id","company_id");--> statement-breakpoint
CREATE INDEX "quote_lines_quote_idx" ON "quote_lines" USING btree ("quote_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "quotes_number_version_uq" ON "quotes" USING btree ("account_id","year","number","version") WHERE "quotes"."number" is not null;--> statement-breakpoint
CREATE INDEX "quotes_deal_idx" ON "quotes" USING btree ("account_id","deal_id");--> statement-breakpoint
CREATE INDEX "quotes_contact_idx" ON "quotes" USING btree ("account_id","contact_id");--> statement-breakpoint
CREATE INDEX "quotes_status_idx" ON "quotes" USING btree ("account_id","status","sent_at");--> statement-breakpoint
CREATE INDEX "reminders_due_idx" ON "reminders" USING btree ("account_id","due_on") WHERE "reminders"."done_at" is null;--> statement-breakpoint
CREATE INDEX "reminders_assigned_idx" ON "reminders" USING btree ("account_id","assigned_user_id","due_on");--> statement-breakpoint
CREATE INDEX "reminders_links_idx" ON "reminders" USING btree ("account_id","contact_id","company_id","deal_id");--> statement-breakpoint
CREATE INDEX "sales_pipelines_account_idx" ON "sales_pipelines" USING btree ("account_id","position");--> statement-breakpoint
CREATE INDEX "sales_stages_pipeline_idx" ON "sales_stages" USING btree ("pipeline_id","position");--> statement-breakpoint
CREATE POLICY "catalog_items_select" ON "catalog_items" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("catalog_items"."account_id" in (select public.permitted_account_ids('sales', 'view')));--> statement-breakpoint
CREATE POLICY "catalog_items_insert" ON "catalog_items" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("catalog_items"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "catalog_items_update" ON "catalog_items" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("catalog_items"."account_id" in (select public.permitted_account_ids('sales', 'edit'))) WITH CHECK ("catalog_items"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "catalog_items_delete" ON "catalog_items" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("catalog_items"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "deals_select" ON "deals" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("deals"."account_id" in (select public.permitted_account_ids('sales', 'view')));--> statement-breakpoint
CREATE POLICY "deals_insert" ON "deals" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("deals"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "deals_update" ON "deals" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("deals"."account_id" in (select public.permitted_account_ids('sales', 'edit'))) WITH CHECK ("deals"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "deals_delete" ON "deals" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("deals"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "deals_mail_select" ON "deals" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("deals"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "quote_counters_select" ON "quote_counters" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("quote_counters"."account_id" in (select public.permitted_account_ids('sales', 'view')));--> statement-breakpoint
CREATE POLICY "quote_counters_insert" ON "quote_counters" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("quote_counters"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "quote_counters_update" ON "quote_counters" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("quote_counters"."account_id" in (select public.permitted_account_ids('sales', 'edit'))) WITH CHECK ("quote_counters"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "quote_lines_select" ON "quote_lines" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("quote_lines"."account_id" in (select public.permitted_account_ids('sales', 'view')));--> statement-breakpoint
CREATE POLICY "quote_lines_insert" ON "quote_lines" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("quote_lines"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "quote_lines_update" ON "quote_lines" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("quote_lines"."account_id" in (select public.permitted_account_ids('sales', 'edit'))) WITH CHECK ("quote_lines"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "quote_lines_delete" ON "quote_lines" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("quote_lines"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "quote_lines_mail_select" ON "quote_lines" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("quote_lines"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "quotes_select" ON "quotes" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("quotes"."account_id" in (select public.permitted_account_ids('sales', 'view')));--> statement-breakpoint
CREATE POLICY "quotes_insert" ON "quotes" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("quotes"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "quotes_update" ON "quotes" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("quotes"."account_id" in (select public.permitted_account_ids('sales', 'edit'))) WITH CHECK ("quotes"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "quotes_delete" ON "quotes" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("quotes"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "quotes_mail_select" ON "quotes" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("quotes"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "quotes_mail_update" ON "quotes" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("quotes"."account_id" = (select public.mail_account_id())) WITH CHECK ("quotes"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "reminders_select" ON "reminders" AS PERMISSIVE FOR SELECT TO "authenticated" USING (("reminders"."account_id" in (select public.member_account_ids()) and ("reminders"."account_id" in (select public.owner_account_ids()) or "reminders"."created_by" = (select auth.uid()) or "reminders"."assigned_user_id" = (select auth.uid())
    or (("reminders"."contact_id" is not null or "reminders"."company_id" is not null) and "reminders"."account_id" in (select public.permitted_account_ids('contacts', 'view')))
    or ("reminders"."deal_id" is not null and "reminders"."account_id" in (select public.permitted_account_ids('sales', 'view'))))));--> statement-breakpoint
CREATE POLICY "reminders_insert" ON "reminders" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("reminders"."created_by" = (select auth.uid()) and "reminders"."account_id" in (select public.member_account_ids()) and (("reminders"."contact_id" is null and "reminders"."company_id" is null) or "reminders"."account_id" in (select public.permitted_account_ids('contacts', 'view')))
    and ("reminders"."deal_id" is null or "reminders"."account_id" in (select public.permitted_account_ids('sales', 'view'))));--> statement-breakpoint
CREATE POLICY "reminders_update" ON "reminders" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (("reminders"."account_id" in (select public.member_account_ids()) and ("reminders"."account_id" in (select public.owner_account_ids()) or "reminders"."created_by" = (select auth.uid()) or "reminders"."assigned_user_id" = (select auth.uid())
    or (("reminders"."contact_id" is not null or "reminders"."company_id" is not null) and "reminders"."account_id" in (select public.permitted_account_ids('contacts', 'view')))
    or ("reminders"."deal_id" is not null and "reminders"."account_id" in (select public.permitted_account_ids('sales', 'view')))))) WITH CHECK (("reminders"."account_id" in (select public.member_account_ids()) and ("reminders"."account_id" in (select public.owner_account_ids()) or "reminders"."created_by" = (select auth.uid()) or "reminders"."assigned_user_id" = (select auth.uid())
    or (("reminders"."contact_id" is not null or "reminders"."company_id" is not null) and "reminders"."account_id" in (select public.permitted_account_ids('contacts', 'view')))
    or ("reminders"."deal_id" is not null and "reminders"."account_id" in (select public.permitted_account_ids('sales', 'view'))))) and (("reminders"."contact_id" is null and "reminders"."company_id" is null) or "reminders"."account_id" in (select public.permitted_account_ids('contacts', 'view')))
    and ("reminders"."deal_id" is null or "reminders"."account_id" in (select public.permitted_account_ids('sales', 'view'))));--> statement-breakpoint
CREATE POLICY "reminders_delete" ON "reminders" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("reminders"."account_id" in (select public.member_account_ids()) and ("reminders"."account_id" in (select public.owner_account_ids()) or "reminders"."created_by" = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "reminders_mail_select" ON "reminders" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("reminders"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "reminders_mail_insert" ON "reminders" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("reminders"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "sales_pipelines_select" ON "sales_pipelines" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("sales_pipelines"."account_id" in (select public.permitted_account_ids('sales', 'view')));--> statement-breakpoint
CREATE POLICY "sales_pipelines_insert" ON "sales_pipelines" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("sales_pipelines"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "sales_pipelines_update" ON "sales_pipelines" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("sales_pipelines"."account_id" in (select public.permitted_account_ids('settings', 'edit'))) WITH CHECK ("sales_pipelines"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "sales_pipelines_delete" ON "sales_pipelines" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("sales_pipelines"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "sales_pipelines_mail_select" ON "sales_pipelines" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("sales_pipelines"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "sales_stages_select" ON "sales_stages" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("sales_stages"."account_id" in (select public.permitted_account_ids('sales', 'view')));--> statement-breakpoint
CREATE POLICY "sales_stages_insert" ON "sales_stages" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("sales_stages"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "sales_stages_update" ON "sales_stages" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("sales_stages"."account_id" in (select public.permitted_account_ids('settings', 'edit'))) WITH CHECK ("sales_stages"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "sales_stages_delete" ON "sales_stages" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("sales_stages"."account_id" in (select public.permitted_account_ids('settings', 'edit')));--> statement-breakpoint
CREATE POLICY "sales_stages_mail_select" ON "sales_stages" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("sales_stages"."account_id" = (select public.mail_account_id()));