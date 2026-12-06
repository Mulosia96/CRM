CREATE TABLE "contract_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"key" text,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contract_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contract_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"name" text NOT NULL,
	"path" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contract_files_name_check" CHECK (length(trim("contract_files"."name")) between 1 and 200),
	CONSTRAINT "contract_files_size_check" CHECK ("contract_files"."size" between 1 and 10485760)
);
--> statement-breakpoint
ALTER TABLE "contract_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contracts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"title" text NOT NULL,
	"kind" text DEFAULT 'Altro' NOT NULL,
	"contact_id" uuid,
	"company_id" uuid,
	"value_cents" integer DEFAULT 0 NOT NULL,
	"frequency" text DEFAULT 'year' NOT NULL,
	"signed_on" date,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"tacit_renewal" boolean DEFAULT false NOT NULL,
	"renewal_months" integer,
	"notice_days" integer DEFAULT 0 NOT NULL,
	"alert_days" jsonb DEFAULT '[60, 30]'::jsonb NOT NULL,
	"notice_alert_days" integer DEFAULT 15,
	"owner_user_id" uuid,
	"status" text DEFAULT 'active' NOT NULL,
	"cancelled_on" date,
	"cancel_reason" text,
	"renewals" integer DEFAULT 0 NOT NULL,
	"deal_id" uuid,
	"quote_id" uuid,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contracts_title_check" CHECK (length(trim("contracts"."title")) between 1 and 160),
	CONSTRAINT "contracts_kind_check" CHECK (length(trim("contracts"."kind")) between 1 and 40),
	CONSTRAINT "contracts_customer_check" CHECK ("contracts"."contact_id" is not null or "contracts"."company_id" is not null or "contracts"."status" <> 'active'),
	CONSTRAINT "contracts_value_check" CHECK ("contracts"."value_cents" between 0 and 2000000000),
	CONSTRAINT "contracts_frequency_check" CHECK ("contracts"."frequency" in ('once', 'month', 'year')),
	CONSTRAINT "contracts_status_check" CHECK ("contracts"."status" in ('draft', 'active', 'expired', 'cancelled')),
	CONSTRAINT "contracts_dates_check" CHECK ("contracts"."ends_on" is null or "contracts"."ends_on" >= "contracts"."starts_on"),
	CONSTRAINT "contracts_renewal_check" CHECK ("contracts"."renewal_months" is null or "contracts"."renewal_months" between 1 and 120),
	CONSTRAINT "contracts_notice_check" CHECK ("contracts"."notice_days" between 0 and 365),
	CONSTRAINT "contracts_notice_alert_check" CHECK ("contracts"."notice_alert_days" is null or "contracts"."notice_alert_days" between 0 and 180),
	CONSTRAINT "contracts_alert_days_check" CHECK (jsonb_typeof("contracts"."alert_days") = 'array' and jsonb_array_length("contracts"."alert_days") <= 4),
	CONSTRAINT "contracts_notes_check" CHECK ("contracts"."notes" is null or length("contracts"."notes") <= 4000),
	CONSTRAINT "contracts_cancel_reason_check" CHECK ("contracts"."cancel_reason" is null or length("contracts"."cancel_reason") <= 500)
);
--> statement-breakpoint
ALTER TABLE "contracts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contract_events" ADD CONSTRAINT "contract_events_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_events" ADD CONSTRAINT "contract_events_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_events" ADD CONSTRAINT "contract_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_files" ADD CONSTRAINT "contract_files_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_files" ADD CONSTRAINT "contract_files_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_files" ADD CONSTRAINT "contract_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contract_events_key_idx" ON "contract_events" USING btree ("contract_id","key") WHERE "contract_events"."key" is not null;--> statement-breakpoint
CREATE INDEX "contract_events_contract_idx" ON "contract_events" USING btree ("account_id","contract_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "contract_files_path_idx" ON "contract_files" USING btree ("path");--> statement-breakpoint
CREATE INDEX "contract_files_contract_idx" ON "contract_files" USING btree ("account_id","contract_id");--> statement-breakpoint
CREATE INDEX "contracts_account_idx" ON "contracts" USING btree ("account_id","status","ends_on");--> statement-breakpoint
CREATE INDEX "contracts_contact_idx" ON "contracts" USING btree ("account_id","contact_id");--> statement-breakpoint
CREATE INDEX "contracts_company_idx" ON "contracts" USING btree ("account_id","company_id");--> statement-breakpoint
CREATE INDEX "contracts_deal_idx" ON "contracts" USING btree ("account_id","deal_id");--> statement-breakpoint
CREATE POLICY "contract_events_select" ON "contract_events" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("contract_events"."account_id" in (select public.permitted_account_ids('sales', 'view')));--> statement-breakpoint
CREATE POLICY "contract_events_insert" ON "contract_events" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("contract_events"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "contract_events_update" ON "contract_events" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("contract_events"."account_id" in (select public.permitted_account_ids('sales', 'edit'))) WITH CHECK ("contract_events"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "contract_events_delete" ON "contract_events" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("contract_events"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "contract_events_mail_select" ON "contract_events" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("contract_events"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "contract_events_mail_insert" ON "contract_events" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("contract_events"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "contract_files_select" ON "contract_files" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("contract_files"."account_id" in (select public.permitted_account_ids('sales', 'view')));--> statement-breakpoint
CREATE POLICY "contract_files_insert" ON "contract_files" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("contract_files"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "contract_files_update" ON "contract_files" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("contract_files"."account_id" in (select public.permitted_account_ids('sales', 'edit'))) WITH CHECK ("contract_files"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "contract_files_delete" ON "contract_files" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("contract_files"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "contracts_select" ON "contracts" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("contracts"."account_id" in (select public.permitted_account_ids('sales', 'view')));--> statement-breakpoint
CREATE POLICY "contracts_insert" ON "contracts" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("contracts"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "contracts_update" ON "contracts" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("contracts"."account_id" in (select public.permitted_account_ids('sales', 'edit'))) WITH CHECK ("contracts"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "contracts_delete" ON "contracts" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("contracts"."account_id" in (select public.permitted_account_ids('sales', 'edit')));--> statement-breakpoint
CREATE POLICY "contracts_mail_select" ON "contracts" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("contracts"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "contracts_mail_update" ON "contracts" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("contracts"."account_id" = (select public.mail_account_id())) WITH CHECK ("contracts"."account_id" = (select public.mail_account_id()));