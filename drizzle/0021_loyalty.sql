CREATE TABLE "loyalty_cards" (
	"contact_id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"enrolled_at" timestamp with time zone DEFAULT now() NOT NULL,
	"enrolled_via" text NOT NULL,
	"birthday_day" integer,
	"birthday_month" integer,
	"birthday_set_at" timestamp with time zone,
	"birthday_used_year" integer,
	CONSTRAINT "loyalty_cards_via_check" CHECK ("loyalty_cards"."enrolled_via" in ('cassa','sito','manuale','import'))
);
--> statement-breakpoint
ALTER TABLE "loyalty_cards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "loyalty_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"kind" text NOT NULL,
	"order_id" uuid,
	"reward_id" uuid,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loyalty_ledger_kind_check" CHECK ("loyalty_ledger"."kind" in ('earn','welcome','redeem','refund','adjust','birthday'))
);
--> statement-breakpoint
ALTER TABLE "loyalty_ledger" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "loyalty_programs" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"settings" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "loyalty_programs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "loyalty_rewards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"cost" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loyalty_rewards_cost_check" CHECK ("loyalty_rewards"."cost" > 0)
);
--> statement-breakpoint
ALTER TABLE "loyalty_rewards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "loyalty_cards" ADD CONSTRAINT "loyalty_cards_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_cards" ADD CONSTRAINT "loyalty_cards_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_ledger" ADD CONSTRAINT "loyalty_ledger_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_ledger" ADD CONSTRAINT "loyalty_ledger_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_ledger" ADD CONSTRAINT "loyalty_ledger_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_ledger" ADD CONSTRAINT "loyalty_ledger_reward_id_loyalty_rewards_id_fk" FOREIGN KEY ("reward_id") REFERENCES "public"."loyalty_rewards"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_ledger" ADD CONSTRAINT "loyalty_ledger_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_programs" ADD CONSTRAINT "loyalty_programs_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_rewards" ADD CONSTRAINT "loyalty_rewards_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "loyalty_cards_account_idx" ON "loyalty_cards" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "loyalty_ledger_once_per_order_idx" ON "loyalty_ledger" USING btree ("order_id","kind") WHERE "loyalty_ledger"."kind" in ('earn','welcome','refund');--> statement-breakpoint
CREATE INDEX "loyalty_ledger_contact_idx" ON "loyalty_ledger" USING btree ("account_id","contact_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "loyalty_rewards_account_idx" ON "loyalty_rewards" USING btree ("account_id","position");--> statement-breakpoint
CREATE POLICY "consents_site_select" ON "consents" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("consents"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "consents_site_insert" ON "consents" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("consents"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "timeline_events_site_insert" ON "timeline_events" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("timeline_events"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_cards_select" ON "loyalty_cards" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("loyalty_cards"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_cards_insert" ON "loyalty_cards" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("loyalty_cards"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_cards_update" ON "loyalty_cards" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("loyalty_cards"."account_id" in (select public.member_account_ids())) WITH CHECK ("loyalty_cards"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_cards_delete" ON "loyalty_cards" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("loyalty_cards"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_cards_site_select" ON "loyalty_cards" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("loyalty_cards"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_cards_site_insert" ON "loyalty_cards" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("loyalty_cards"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_cards_site_update" ON "loyalty_cards" AS PERMISSIVE FOR UPDATE TO "crm_site" USING ("loyalty_cards"."account_id" = (select public.site_account_id())) WITH CHECK ("loyalty_cards"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_ledger_select" ON "loyalty_ledger" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("loyalty_ledger"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_ledger_insert" ON "loyalty_ledger" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("loyalty_ledger"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_ledger_update" ON "loyalty_ledger" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("loyalty_ledger"."account_id" in (select public.member_account_ids())) WITH CHECK ("loyalty_ledger"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_ledger_site_select" ON "loyalty_ledger" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("loyalty_ledger"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_ledger_site_insert" ON "loyalty_ledger" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("loyalty_ledger"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_programs_select" ON "loyalty_programs" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("loyalty_programs"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_programs_insert" ON "loyalty_programs" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("loyalty_programs"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_programs_update" ON "loyalty_programs" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("loyalty_programs"."account_id" in (select public.member_account_ids())) WITH CHECK ("loyalty_programs"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_programs_delete" ON "loyalty_programs" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("loyalty_programs"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_programs_site_select" ON "loyalty_programs" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("loyalty_programs"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "loyalty_rewards_select" ON "loyalty_rewards" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("loyalty_rewards"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_rewards_insert" ON "loyalty_rewards" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("loyalty_rewards"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_rewards_update" ON "loyalty_rewards" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("loyalty_rewards"."account_id" in (select public.member_account_ids())) WITH CHECK ("loyalty_rewards"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_rewards_delete" ON "loyalty_rewards" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("loyalty_rewards"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "loyalty_rewards_site_select" ON "loyalty_rewards" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("loyalty_rewards"."account_id" = (select public.site_account_id()));