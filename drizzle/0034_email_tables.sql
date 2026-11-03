CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"subject" text NOT NULL,
	"preheader" text,
	"blocks" jsonb NOT NULL,
	"audience" jsonb DEFAULT '{"lists":[],"segments":[],"excludeLists":[],"excludeSegments":[]}'::jsonb NOT NULL,
	"scheduled_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"event_id" uuid,
	"links" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_by" uuid,
	"sent_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaigns_status_check" CHECK ("campaigns"."status" in ('draft','scheduled','sending','sent','cancelled'))
);
--> statement-breakpoint
ALTER TABLE "campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "email_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"campaign_id" uuid,
	"contact_id" uuid,
	"to_email" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"skip_reason" text,
	"subject" text NOT NULL,
	"body" jsonb,
	"links" text[] DEFAULT '{}'::text[] NOT NULL,
	"provider_id" text,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"opened_at" timestamp with time zone,
	"first_click_at" timestamp with time zone,
	"last_click_at" timestamp with time zone,
	"clicks" integer DEFAULT 0 NOT NULL,
	"unsubscribed_at" timestamp with time zone,
	"error" text,
	"created_by" uuid,
	CONSTRAINT "email_messages_kind_check" CHECK ("email_messages"."kind" in ('campaign','single','confirm','test','system')),
	CONSTRAINT "email_messages_status_check" CHECK ("email_messages"."status" in ('queued','sending','sent','delivered','bounced','complained','failed','interrupted','skipped'))
);
--> statement-breakpoint
ALTER TABLE "email_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "email_settings" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"sender_name" text,
	"reply_to" text,
	"logo_url" text,
	"primary_color" text,
	"footer_text" text,
	"website" text,
	"first_send_at" timestamp with time zone,
	"suspended_at" timestamp with time zone,
	"suspended_reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_settings_color_check" CHECK ("email_settings"."primary_color" is null or "email_settings"."primary_color" ~ '^#[0-9a-fA-F]{6}$')
);
--> statement-breakpoint
ALTER TABLE "email_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "email_suppressions" (
	"email" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_suppressions_lower_check" CHECK ("email_suppressions"."email" = lower("email_suppressions"."email"))
);
--> statement-breakpoint
ALTER TABLE "email_suppressions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "email_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'altro' NOT NULL,
	"subject" text NOT NULL,
	"blocks" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "list_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"list_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"status" text NOT NULL,
	"source" text NOT NULL,
	"form_id" uuid,
	"subscribed_at" timestamp with time zone,
	"unsubscribed_at" timestamp with time zone,
	"confirm_token_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "list_subscriptions_status_check" CHECK ("list_subscriptions"."status" in ('pending','subscribed','unsubscribed')),
	CONSTRAINT "list_subscriptions_source_check" CHECK ("list_subscriptions"."source" in ('manual','import','form','segment'))
);
--> statement-breakpoint
ALTER TABLE "list_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mailing_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"segment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mailing_lists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "account_occasions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"month" integer NOT NULL,
	"day" integer NOT NULL,
	CONSTRAINT "account_occasions_date_check" CHECK ("account_occasions"."month" between 1 and 12 and "account_occasions"."day" between 1 and 31)
);
--> statement-breakpoint
ALTER TABLE "account_occasions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "event_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"status" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_people_status_check" CHECK ("event_people"."status" in ('invited','registered','present'))
);
--> statement-breakpoint
ALTER TABLE "event_people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"place" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_type_check" CHECK ("events"."type" in ('promo','live')),
	CONSTRAINT "events_dates_check" CHECK ("events"."ends_on" >= "events"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_sent_by_users_id_fk" FOREIGN KEY ("sent_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_settings" ADD CONSTRAINT "email_settings_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_subscriptions" ADD CONSTRAINT "list_subscriptions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_subscriptions" ADD CONSTRAINT "list_subscriptions_list_id_mailing_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."mailing_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_subscriptions" ADD CONSTRAINT "list_subscriptions_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_subscriptions" ADD CONSTRAINT "list_subscriptions_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mailing_lists" ADD CONSTRAINT "mailing_lists_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mailing_lists" ADD CONSTRAINT "mailing_lists_segment_id_segments_id_fk" FOREIGN KEY ("segment_id") REFERENCES "public"."segments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_occasions" ADD CONSTRAINT "account_occasions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_people" ADD CONSTRAINT "event_people_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_people" ADD CONSTRAINT "event_people_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_people" ADD CONSTRAINT "event_people_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaigns_account_idx" ON "campaigns" USING btree ("account_id","status");--> statement-breakpoint
CREATE INDEX "campaigns_due_idx" ON "campaigns" USING btree ("scheduled_at") WHERE "campaigns"."status" = 'scheduled';--> statement-breakpoint
CREATE UNIQUE INDEX "email_messages_campaign_contact_idx" ON "email_messages" USING btree ("campaign_id","contact_id") WHERE "email_messages"."campaign_id" is not null;--> statement-breakpoint
CREATE INDEX "email_messages_queue_idx" ON "email_messages" USING btree ("queued_at") WHERE "email_messages"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "email_messages_provider_idx" ON "email_messages" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "email_messages_contact_idx" ON "email_messages" USING btree ("account_id","contact_id");--> statement-breakpoint
CREATE INDEX "email_messages_campaign_idx" ON "email_messages" USING btree ("campaign_id","status");--> statement-breakpoint
CREATE INDEX "email_templates_account_idx" ON "email_templates" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "list_subscriptions_unique_idx" ON "list_subscriptions" USING btree ("list_id","contact_id");--> statement-breakpoint
CREATE INDEX "list_subscriptions_contact_idx" ON "list_subscriptions" USING btree ("account_id","contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mailing_lists_name_idx" ON "mailing_lists" USING btree ("account_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "event_people_unique_idx" ON "event_people" USING btree ("event_id","contact_id");--> statement-breakpoint
CREATE INDEX "event_people_contact_idx" ON "event_people" USING btree ("account_id","contact_id");--> statement-breakpoint
CREATE INDEX "events_account_idx" ON "events" USING btree ("account_id","starts_on");--> statement-breakpoint
CREATE POLICY "accounts_mail_select" ON "accounts" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("accounts"."id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "companies_mail_select" ON "companies" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("companies"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "contact_companies_mail_select" ON "contact_companies" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("contact_companies"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "contacts_mail_select" ON "contacts" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("contacts"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "custom_field_defs_mail_select" ON "custom_field_defs" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("custom_field_defs"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "entity_tags_mail_select" ON "entity_tags" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("entity_tags"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "tags_mail_select" ON "tags" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("tags"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "consents_mail_select" ON "consents" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("consents"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "consents_mail_insert" ON "consents" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("consents"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "timeline_events_mail_insert" ON "timeline_events" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("timeline_events"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "segment_members_mail_select" ON "segment_members" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("segment_members"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "segments_mail_select" ON "segments" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("segments"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "forms_mail_select" ON "forms" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("forms"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "orders_mail_select" ON "orders" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("orders"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_cards_mail_select" ON "loyalty_cards" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("loyalty_cards"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_ledger_mail_select" ON "loyalty_ledger" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("loyalty_ledger"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_programs_mail_select" ON "loyalty_programs" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("loyalty_programs"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_rewards_mail_select" ON "loyalty_rewards" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("loyalty_rewards"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "campaigns_select" ON "campaigns" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("campaigns"."account_id" in (select public.permitted_account_ids('campaigns', 'view')));--> statement-breakpoint
CREATE POLICY "campaigns_insert" ON "campaigns" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("campaigns"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "campaigns_update" ON "campaigns" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("campaigns"."account_id" in (select public.permitted_account_ids('campaigns', 'edit'))) WITH CHECK ("campaigns"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "campaigns_delete" ON "campaigns" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("campaigns"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "campaigns_mail_select" ON "campaigns" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("campaigns"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "campaigns_mail_update" ON "campaigns" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("campaigns"."account_id" = (select public.mail_account_id())) WITH CHECK ("campaigns"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "email_messages_select" ON "email_messages" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("email_messages"."account_id" in (select public.permitted_account_ids('campaigns', 'view')));--> statement-breakpoint
CREATE POLICY "email_messages_insert" ON "email_messages" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("email_messages"."account_id" in (select public.member_account_ids()) and (("email_messages"."kind" = 'single' and "email_messages"."account_id" in (select public.permitted_account_ids('contacts', 'edit'))) or ("email_messages"."kind" = 'test' and "email_messages"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')))));--> statement-breakpoint
CREATE POLICY "email_messages_mail_select" ON "email_messages" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("email_messages"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "email_messages_mail_insert" ON "email_messages" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("email_messages"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "email_messages_mail_update" ON "email_messages" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("email_messages"."account_id" = (select public.mail_account_id())) WITH CHECK ("email_messages"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "email_messages_mail_delete" ON "email_messages" AS PERMISSIVE FOR DELETE TO "crm_mail" USING ("email_messages"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "email_messages_site_insert" ON "email_messages" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("email_messages"."account_id" = (select public.site_account_id()) and "email_messages"."kind" = 'confirm');--> statement-breakpoint
CREATE POLICY "email_settings_select" ON "email_settings" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("email_settings"."account_id" in (select public.permitted_account_ids('campaigns', 'view')));--> statement-breakpoint
CREATE POLICY "email_settings_insert" ON "email_settings" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("email_settings"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "email_settings_update" ON "email_settings" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("email_settings"."account_id" in (select public.permitted_account_ids('campaigns', 'edit'))) WITH CHECK ("email_settings"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "email_settings_delete" ON "email_settings" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("email_settings"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "email_settings_mail_select" ON "email_settings" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("email_settings"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "email_settings_mail_insert" ON "email_settings" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("email_settings"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "email_settings_mail_update" ON "email_settings" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("email_settings"."account_id" = (select public.mail_account_id())) WITH CHECK ("email_settings"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "email_suppressions_mail_select" ON "email_suppressions" AS PERMISSIVE FOR SELECT TO "crm_mail" USING (true);--> statement-breakpoint
CREATE POLICY "email_suppressions_mail_insert" ON "email_suppressions" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "email_templates_select" ON "email_templates" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("email_templates"."account_id" in (select public.permitted_account_ids('campaigns', 'view')));--> statement-breakpoint
CREATE POLICY "email_templates_insert" ON "email_templates" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("email_templates"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "email_templates_update" ON "email_templates" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("email_templates"."account_id" in (select public.permitted_account_ids('campaigns', 'edit'))) WITH CHECK ("email_templates"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "email_templates_delete" ON "email_templates" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("email_templates"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "list_subscriptions_select" ON "list_subscriptions" AS PERMISSIVE FOR SELECT TO "authenticated" USING (("list_subscriptions"."account_id" in (select public.permitted_account_ids('lists', 'view')) or "list_subscriptions"."account_id" in (select public.permitted_account_ids('campaigns', 'view'))));--> statement-breakpoint
CREATE POLICY "list_subscriptions_insert" ON "list_subscriptions" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("list_subscriptions"."account_id" in (select public.permitted_account_ids('lists', 'edit')));--> statement-breakpoint
CREATE POLICY "list_subscriptions_update" ON "list_subscriptions" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("list_subscriptions"."account_id" in (select public.permitted_account_ids('lists', 'edit'))) WITH CHECK ("list_subscriptions"."account_id" in (select public.permitted_account_ids('lists', 'edit')));--> statement-breakpoint
CREATE POLICY "list_subscriptions_delete" ON "list_subscriptions" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("list_subscriptions"."account_id" in (select public.permitted_account_ids('lists', 'edit')));--> statement-breakpoint
CREATE POLICY "list_subscriptions_mail_select" ON "list_subscriptions" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("list_subscriptions"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "list_subscriptions_mail_insert" ON "list_subscriptions" AS PERMISSIVE FOR INSERT TO "crm_mail" WITH CHECK ("list_subscriptions"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "list_subscriptions_mail_update" ON "list_subscriptions" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("list_subscriptions"."account_id" = (select public.mail_account_id())) WITH CHECK ("list_subscriptions"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "list_subscriptions_site_select" ON "list_subscriptions" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("list_subscriptions"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "list_subscriptions_site_insert" ON "list_subscriptions" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("list_subscriptions"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "list_subscriptions_site_update" ON "list_subscriptions" AS PERMISSIVE FOR UPDATE TO "crm_site" USING ("list_subscriptions"."account_id" = (select public.site_account_id())) WITH CHECK ("list_subscriptions"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "mailing_lists_select" ON "mailing_lists" AS PERMISSIVE FOR SELECT TO "authenticated" USING (("mailing_lists"."account_id" in (select public.permitted_account_ids('lists', 'view')) or "mailing_lists"."account_id" in (select public.permitted_account_ids('campaigns', 'view'))));--> statement-breakpoint
CREATE POLICY "mailing_lists_insert" ON "mailing_lists" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("mailing_lists"."account_id" in (select public.permitted_account_ids('lists', 'edit')));--> statement-breakpoint
CREATE POLICY "mailing_lists_update" ON "mailing_lists" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("mailing_lists"."account_id" in (select public.permitted_account_ids('lists', 'edit'))) WITH CHECK ("mailing_lists"."account_id" in (select public.permitted_account_ids('lists', 'edit')));--> statement-breakpoint
CREATE POLICY "mailing_lists_delete" ON "mailing_lists" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("mailing_lists"."account_id" in (select public.permitted_account_ids('lists', 'edit')));--> statement-breakpoint
CREATE POLICY "mailing_lists_mail_select" ON "mailing_lists" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("mailing_lists"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "mailing_lists_site_select" ON "mailing_lists" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("mailing_lists"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "account_occasions_select" ON "account_occasions" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("account_occasions"."account_id" in (select public.permitted_account_ids('campaigns', 'view')));--> statement-breakpoint
CREATE POLICY "account_occasions_insert" ON "account_occasions" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("account_occasions"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "account_occasions_update" ON "account_occasions" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("account_occasions"."account_id" in (select public.permitted_account_ids('campaigns', 'edit'))) WITH CHECK ("account_occasions"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "account_occasions_delete" ON "account_occasions" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("account_occasions"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "event_people_select" ON "event_people" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("event_people"."account_id" in (select public.permitted_account_ids('campaigns', 'view')));--> statement-breakpoint
CREATE POLICY "event_people_insert" ON "event_people" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("event_people"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "event_people_update" ON "event_people" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("event_people"."account_id" in (select public.permitted_account_ids('campaigns', 'edit'))) WITH CHECK ("event_people"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "event_people_delete" ON "event_people" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("event_people"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "events_select" ON "events" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("events"."account_id" in (select public.permitted_account_ids('campaigns', 'view')));--> statement-breakpoint
CREATE POLICY "events_insert" ON "events" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("events"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "events_update" ON "events" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("events"."account_id" in (select public.permitted_account_ids('campaigns', 'edit'))) WITH CHECK ("events"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "events_delete" ON "events" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("events"."account_id" in (select public.permitted_account_ids('campaigns', 'edit')));--> statement-breakpoint
CREATE POLICY "events_mail_select" ON "events" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("events"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
ALTER POLICY "timeline_events_select" ON "timeline_events" TO authenticated USING ("timeline_events"."account_id" in (select public.member_account_ids()) and ("timeline_events"."kind" not in ('order', 'points', 'loyalty_joined', 'email_sent', 'email_single') or ("timeline_events"."kind" = 'order' and "timeline_events"."account_id" in (select public.permitted_account_ids('orders', 'view'))) or ("timeline_events"."kind" in ('points', 'loyalty_joined') and "timeline_events"."account_id" in (select public.permitted_account_ids('loyalty_desk', 'view'))) or ("timeline_events"."kind" in ('email_sent', 'email_single') and "timeline_events"."account_id" in (select public.permitted_account_ids('campaigns', 'view')))));