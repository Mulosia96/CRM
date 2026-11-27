CREATE TABLE "automation_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"automation_id" uuid NOT NULL,
	"name" text NOT NULL,
	"subject" text NOT NULL,
	"preheader" text,
	"blocks" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "automation_emails" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "automation_enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"automation_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"entry_key" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"exit_reason" text,
	"next_step_id" text,
	"wake_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"via" text DEFAULT 'other' NOT NULL,
	"list_id" uuid,
	"context" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"entered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "automation_enrollments_status_check" CHECK ("automation_enrollments"."status" in ('active','done','exited')),
	CONSTRAINT "automation_enrollments_via_check" CHECK ("automation_enrollments"."via" in ('list','segment','other'))
);
--> statement-breakpoint
ALTER TABLE "automation_enrollments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "automation_runs_state" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "automation_runs_state" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "automation_signals" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"contact_id" uuid,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "automation_signals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "automation_step_runs" (
	"enrollment_id" uuid NOT NULL,
	"step_id" text NOT NULL,
	"account_id" uuid NOT NULL,
	"outcome" text NOT NULL,
	"done_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "automation_step_runs_enrollment_id_step_id_pk" PRIMARY KEY("enrollment_id","step_id")
);
--> statement-breakpoint
ALTER TABLE "automation_step_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "automations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"trigger" jsonb NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reentry" text DEFAULT 'never' NOT NULL,
	"reentry_days" integer,
	"schedule" jsonb,
	"template_key" text,
	"version" integer DEFAULT 1 NOT NULL,
	"activated_at" timestamp with time zone,
	"activated_by" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "automations_kind_check" CHECK ("automations"."kind" in ('sequence','newsletter','trigger')),
	CONSTRAINT "automations_status_check" CHECK ("automations"."status" in ('draft','active','paused','off')),
	CONSTRAINT "automations_reentry_check" CHECK ("automations"."reentry" in ('never','yearly','every')),
	CONSTRAINT "automations_reentry_days_check" CHECK ("automations"."reentry" <> 'every' or "automations"."reentry_days" >= 1)
);
--> statement-breakpoint
ALTER TABLE "automations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"href" text,
	"contact_id" uuid,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "campaigns" DROP CONSTRAINT "campaigns_status_check";--> statement-breakpoint
ALTER TABLE "email_messages" DROP CONSTRAINT "email_messages_kind_check";--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "automation_id" uuid;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN "automation_id" uuid;--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN "enrollment_id" uuid;--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN "step_id" text;--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN "not_after" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "email_settings" ADD COLUMN "weekly_advice" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "email_settings" ADD COLUMN "send_from_hour" integer DEFAULT 8 NOT NULL;--> statement-breakpoint
ALTER TABLE "email_settings" ADD COLUMN "send_to_hour" integer DEFAULT 21 NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_emails" ADD CONSTRAINT "automation_emails_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_emails" ADD CONSTRAINT "automation_emails_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_enrollments" ADD CONSTRAINT "automation_enrollments_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_enrollments" ADD CONSTRAINT "automation_enrollments_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_enrollments" ADD CONSTRAINT "automation_enrollments_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_signals" ADD CONSTRAINT "automation_signals_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_signals" ADD CONSTRAINT "automation_signals_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_step_runs" ADD CONSTRAINT "automation_step_runs_enrollment_id_automation_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."automation_enrollments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_step_runs" ADD CONSTRAINT "automation_step_runs_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_activated_by_users_id_fk" FOREIGN KEY ("activated_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_emails_automation_idx" ON "automation_emails" USING btree ("automation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "automation_enrollments_entry_idx" ON "automation_enrollments" USING btree ("automation_id","contact_id","entry_key");--> statement-breakpoint
CREATE INDEX "automation_enrollments_due_idx" ON "automation_enrollments" USING btree ("wake_at") WHERE "automation_enrollments"."status" = 'active';--> statement-breakpoint
CREATE INDEX "automation_enrollments_contact_idx" ON "automation_enrollments" USING btree ("account_id","contact_id");--> statement-breakpoint
CREATE INDEX "automation_enrollments_automation_idx" ON "automation_enrollments" USING btree ("automation_id","status");--> statement-breakpoint
CREATE INDEX "automation_signals_pending_idx" ON "automation_signals" USING btree ("created_at") WHERE "automation_signals"."processed_at" is null;--> statement-breakpoint
CREATE INDEX "automation_signals_contact_idx" ON "automation_signals" USING btree ("account_id","contact_id");--> statement-breakpoint
CREATE INDEX "automation_step_runs_account_idx" ON "automation_step_runs" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "automations_account_idx" ON "automations" USING btree ("account_id","status");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","account_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_enrollment_id_automation_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."automation_enrollments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaigns_automation_idx" ON "campaigns" USING btree ("automation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "email_messages_enrollment_step_idx" ON "email_messages" USING btree ("enrollment_id","step_id") WHERE "email_messages"."enrollment_id" is not null;--> statement-breakpoint
CREATE INDEX "email_messages_automation_idx" ON "email_messages" USING btree ("automation_id","status");--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_status_check" CHECK ("campaigns"."status" in ('draft','scheduled','sending','sent','cancelled','skipped'));--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_kind_check" CHECK ("email_messages"."kind" in ('campaign','single','confirm','test','system','automation'));--> statement-breakpoint
ALTER TABLE "email_settings" ADD CONSTRAINT "email_settings_weekly_advice_check" CHECK ("email_settings"."weekly_advice" between 1 and 14);--> statement-breakpoint
ALTER TABLE "email_settings" ADD CONSTRAINT "email_settings_window_check" CHECK ("email_settings"."send_from_hour" >= 0 and "email_settings"."send_to_hour" <= 24 and "email_settings"."send_from_hour" < "email_settings"."send_to_hour");--> statement-breakpoint
CREATE POLICY "automation_emails_select" ON "automation_emails" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("automation_emails"."account_id" in (select public.permitted_account_ids('automations', 'view')));--> statement-breakpoint
CREATE POLICY "automation_emails_insert" ON "automation_emails" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("automation_emails"."account_id" in (select public.permitted_account_ids('automations', 'edit')));--> statement-breakpoint
CREATE POLICY "automation_emails_update" ON "automation_emails" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("automation_emails"."account_id" in (select public.permitted_account_ids('automations', 'edit'))) WITH CHECK ("automation_emails"."account_id" in (select public.permitted_account_ids('automations', 'edit')));--> statement-breakpoint
CREATE POLICY "automation_emails_delete" ON "automation_emails" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("automation_emails"."account_id" in (select public.permitted_account_ids('automations', 'edit')));--> statement-breakpoint
CREATE POLICY "automation_emails_mail_select" ON "automation_emails" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("automation_emails"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_enrollments_select" ON "automation_enrollments" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("automation_enrollments"."account_id" in (select public.permitted_account_ids('automations', 'view')));--> statement-breakpoint
CREATE POLICY "automation_enrollments_mail_select" ON "automation_enrollments" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("automation_enrollments"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_enrollments_mail_insert" ON "automation_enrollments" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("automation_enrollments"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_enrollments_mail_update" ON "automation_enrollments" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("automation_enrollments"."account_id" = (select public.mail_account_id())) WITH CHECK ("automation_enrollments"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_enrollments_mail_delete" ON "automation_enrollments" AS PERMISSIVE FOR DELETE TO "crm_mail" USING ("automation_enrollments"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_signals_mail_select" ON "automation_signals" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("automation_signals"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_signals_mail_update" ON "automation_signals" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("automation_signals"."account_id" = (select public.mail_account_id())) WITH CHECK ("automation_signals"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_signals_mail_delete" ON "automation_signals" AS PERMISSIVE FOR DELETE TO "crm_mail" USING ("automation_signals"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_step_runs_select" ON "automation_step_runs" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("automation_step_runs"."account_id" in (select public.permitted_account_ids('automations', 'view')));--> statement-breakpoint
CREATE POLICY "automation_step_runs_mail_select" ON "automation_step_runs" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("automation_step_runs"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_step_runs_mail_insert" ON "automation_step_runs" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("automation_step_runs"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_step_runs_mail_update" ON "automation_step_runs" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("automation_step_runs"."account_id" = (select public.mail_account_id())) WITH CHECK ("automation_step_runs"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_step_runs_mail_delete" ON "automation_step_runs" AS PERMISSIVE FOR DELETE TO "crm_mail" USING ("automation_step_runs"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automations_select" ON "automations" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("automations"."account_id" in (select public.permitted_account_ids('automations', 'view')));--> statement-breakpoint
CREATE POLICY "automations_insert" ON "automations" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("automations"."account_id" in (select public.permitted_account_ids('automations', 'edit')));--> statement-breakpoint
CREATE POLICY "automations_update" ON "automations" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("automations"."account_id" in (select public.permitted_account_ids('automations', 'edit'))) WITH CHECK ("automations"."account_id" in (select public.permitted_account_ids('automations', 'edit')));--> statement-breakpoint
CREATE POLICY "automations_delete" ON "automations" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("automations"."account_id" in (select public.permitted_account_ids('automations', 'edit')));--> statement-breakpoint
CREATE POLICY "automations_mail_select" ON "automations" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("automations"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automations_mail_update" ON "automations" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("automations"."account_id" = (select public.mail_account_id())) WITH CHECK ("automations"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "notifications_select" ON "notifications" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("notifications"."user_id" = (select auth.uid()) and "notifications"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "notifications_update" ON "notifications" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("notifications"."user_id" = (select auth.uid()) and "notifications"."account_id" in (select public.member_account_ids())) WITH CHECK ("notifications"."user_id" = (select auth.uid()) and "notifications"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "notifications_mail_select" ON "notifications" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("notifications"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "notifications_mail_insert" ON "notifications" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("notifications"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "notifications_mail_delete" ON "notifications" AS PERMISSIVE FOR DELETE TO "crm_mail" USING ("notifications"."account_id" = (select public.mail_account_id()));