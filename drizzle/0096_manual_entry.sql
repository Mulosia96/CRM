CREATE TABLE "automation_manual_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"automation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"contact_ids" uuid[] NOT NULL,
	"done" integer DEFAULT 0 NOT NULL,
	"entered" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "automation_manual_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "automation_manual_jobs" ADD CONSTRAINT "automation_manual_jobs_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_manual_jobs" ADD CONSTRAINT "automation_manual_jobs_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_manual_jobs" ADD CONSTRAINT "automation_manual_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_manual_jobs_pending_idx" ON "automation_manual_jobs" USING btree ("created_at") WHERE "automation_manual_jobs"."finished_at" is null;--> statement-breakpoint
CREATE POLICY "automation_manual_jobs_select" ON "automation_manual_jobs" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("automation_manual_jobs"."account_id" in (select public.permitted_account_ids('automations', 'view')));--> statement-breakpoint
CREATE POLICY "automation_manual_jobs_insert" ON "automation_manual_jobs" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("automation_manual_jobs"."account_id" in (select public.permitted_account_ids('automations', 'send')));--> statement-breakpoint
CREATE POLICY "automation_manual_jobs_update" ON "automation_manual_jobs" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("automation_manual_jobs"."account_id" in (select public.permitted_account_ids('automations', 'send'))) WITH CHECK ("automation_manual_jobs"."account_id" in (select public.permitted_account_ids('automations', 'send')));--> statement-breakpoint
CREATE POLICY "automation_manual_jobs_delete" ON "automation_manual_jobs" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("automation_manual_jobs"."account_id" in (select public.permitted_account_ids('automations', 'send')));--> statement-breakpoint
CREATE POLICY "automation_manual_jobs_mail_select" ON "automation_manual_jobs" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("automation_manual_jobs"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_manual_jobs_mail_update" ON "automation_manual_jobs" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("automation_manual_jobs"."account_id" = (select public.mail_account_id())) WITH CHECK ("automation_manual_jobs"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
grant select, update on public.automation_manual_jobs to crm_mail;--> statement-breakpoint
create trigger automation_manual_jobs_support_write after insert or update or delete on public.automation_manual_jobs for each row execute function public.log_support_write();
