ALTER TABLE "list_subscriptions" DROP CONSTRAINT "list_subscriptions_source_check";--> statement-breakpoint
ALTER TABLE "list_subscriptions" ADD CONSTRAINT "list_subscriptions_source_check" CHECK ("list_subscriptions"."source" in ('manual','import','form','segment','automation'));--> statement-breakpoint
CREATE POLICY "entity_tags_mail_insert" ON "entity_tags" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("entity_tags"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "entity_tags_mail_delete" ON "entity_tags" AS PERMISSIVE FOR DELETE TO "crm_mail" USING ("entity_tags"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
-- Steps "add or remove a tag" run as crm_mail (the role of the person who saved the automation was checked then).
grant insert, delete on public.entity_tags to crm_mail;
