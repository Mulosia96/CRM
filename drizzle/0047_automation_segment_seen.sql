CREATE TABLE "automation_segment_seen" (
	"automation_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	CONSTRAINT "automation_segment_seen_automation_id_contact_id_pk" PRIMARY KEY("automation_id","contact_id")
);
--> statement-breakpoint
ALTER TABLE "automation_segment_seen" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "automation_segment_seen" ADD CONSTRAINT "automation_segment_seen_automation_id_automations_id_fk" FOREIGN KEY ("automation_id") REFERENCES "public"."automations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_segment_seen" ADD CONSTRAINT "automation_segment_seen_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_segment_seen" ADD CONSTRAINT "automation_segment_seen_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_segment_seen_account_idx" ON "automation_segment_seen" USING btree ("account_id");--> statement-breakpoint
CREATE POLICY "automation_segment_seen_mail_select" ON "automation_segment_seen" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("automation_segment_seen"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_segment_seen_mail_insert" ON "automation_segment_seen" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("automation_segment_seen"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "automation_segment_seen_mail_delete" ON "automation_segment_seen" AS PERMISSIVE FOR DELETE TO "crm_mail" USING ("automation_segment_seen"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
-- Written only by the worker (crm_mail); users never see it.
grant select, insert, delete on public.automation_segment_seen to crm_mail;
--> statement-breakpoint
revoke all on public.automation_segment_seen from anon, authenticated;
