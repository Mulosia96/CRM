CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"assigned_user_id" uuid,
	"due_on" date,
	"due_time" text,
	"priority" text DEFAULT 'normal' NOT NULL,
	"status" text DEFAULT 'todo' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"contact_id" uuid,
	"company_id" uuid,
	"deal_id" uuid,
	"campaign_id" uuid,
	"automation_id" uuid,
	"due_notified_on" date,
	"done_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_title_check" CHECK (length(trim("tasks"."title")) between 1 and 200),
	CONSTRAINT "tasks_description_check" CHECK ("tasks"."description" is null or length("tasks"."description") <= 4000),
	CONSTRAINT "tasks_time_check" CHECK ("tasks"."due_time" is null or ("tasks"."due_on" is not null and "tasks"."due_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')),
	CONSTRAINT "tasks_priority_check" CHECK ("tasks"."priority" in ('low', 'normal', 'high')),
	CONSTRAINT "tasks_status_check" CHECK ("tasks"."status" in ('todo', 'doing', 'done'))
);
--> statement-breakpoint
ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assigned_user_id_users_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_open_idx" ON "tasks" USING btree ("account_id","due_on") WHERE "tasks"."status" <> 'done';--> statement-breakpoint
CREATE INDEX "tasks_assigned_idx" ON "tasks" USING btree ("account_id","assigned_user_id","status");--> statement-breakpoint
CREATE INDEX "tasks_contact_idx" ON "tasks" USING btree ("account_id","contact_id");--> statement-breakpoint
CREATE INDEX "tasks_company_idx" ON "tasks" USING btree ("account_id","company_id");--> statement-breakpoint
CREATE INDEX "tasks_deal_idx" ON "tasks" USING btree ("account_id","deal_id");--> statement-breakpoint
CREATE POLICY "tasks_select" ON "tasks" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("tasks"."account_id" in (select public.permitted_account_ids('tasks', 'view')));--> statement-breakpoint
CREATE POLICY "tasks_insert" ON "tasks" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("tasks"."created_by" = (select auth.uid()) and "tasks"."account_id" in (select public.permitted_account_ids('tasks', 'edit')) and (("tasks"."contact_id" is null and "tasks"."company_id" is null) or "tasks"."account_id" in (select public.permitted_account_ids('contacts', 'view')))
    and ("tasks"."deal_id" is null or "tasks"."account_id" in (select public.permitted_account_ids('sales', 'view')))
    and ("tasks"."campaign_id" is null or "tasks"."account_id" in (select public.permitted_account_ids('campaigns', 'view'))));--> statement-breakpoint
CREATE POLICY "tasks_update" ON "tasks" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("tasks"."account_id" in (select public.writable_member_account_ids()) and ("tasks"."account_id" in (select public.permitted_account_ids('tasks', 'edit')) or ("tasks"."assigned_user_id" = (select auth.uid()) and "tasks"."account_id" in (select public.permitted_account_ids('tasks', 'view'))))) WITH CHECK ("tasks"."account_id" in (select public.permitted_account_ids('tasks', 'view')) and (("tasks"."contact_id" is null and "tasks"."company_id" is null) or "tasks"."account_id" in (select public.permitted_account_ids('contacts', 'view')))
    and ("tasks"."deal_id" is null or "tasks"."account_id" in (select public.permitted_account_ids('sales', 'view')))
    and ("tasks"."campaign_id" is null or "tasks"."account_id" in (select public.permitted_account_ids('campaigns', 'view'))));--> statement-breakpoint
CREATE POLICY "tasks_delete" ON "tasks" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("tasks"."account_id" in (select public.writable_member_account_ids()) and "tasks"."account_id" in (select public.permitted_account_ids('tasks', 'delete')));--> statement-breakpoint
CREATE POLICY "tasks_mail_select" ON "tasks" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("tasks"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "tasks_mail_insert" ON "tasks" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("tasks"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "tasks_mail_update" ON "tasks" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("tasks"."account_id" = (select public.mail_account_id())) WITH CHECK ("tasks"."account_id" = (select public.mail_account_id()));