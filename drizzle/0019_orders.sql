CREATE TABLE "order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_cents" integer NOT NULL,
	"is_reward" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "order_lines_quantity_check" CHECK ("order_lines"."quantity" > 0),
	CONSTRAINT "order_lines_price_check" CHECK ("order_lines"."unit_price_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "order_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"contact_id" uuid,
	"company_id" uuid,
	"external_id" text,
	"site_key_id" uuid,
	"channel" text NOT NULL,
	"status" text NOT NULL,
	"total_cents" integer NOT NULL,
	"paid_cents" integer NOT NULL,
	"points_expected" integer DEFAULT 0 NOT NULL,
	"ordered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_channel_check" CHECK ("orders"."channel" in ('banco','sito','telefono','altro')),
	CONSTRAINT "orders_status_check" CHECK ("orders"."status" in ('pending','completed','cancelled')),
	CONSTRAINT "orders_amounts_check" CHECK ("orders"."total_cents" >= 0 and "orders"."paid_cents" >= 0 and "orders"."paid_cents" <= "orders"."total_cents")
);
--> statement-breakpoint
ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_site_key_id_site_keys_id_fk" FOREIGN KEY ("site_key_id") REFERENCES "public"."site_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_lines_order_idx" ON "order_lines" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_external_idx" ON "orders" USING btree ("account_id","external_id") WHERE "orders"."external_id" is not null;--> statement-breakpoint
CREATE INDEX "orders_contact_idx" ON "orders" USING btree ("account_id","contact_id","status","ordered_at");--> statement-breakpoint
CREATE INDEX "orders_ordered_idx" ON "orders" USING btree ("account_id","ordered_at");--> statement-breakpoint
CREATE POLICY "order_lines_select" ON "order_lines" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("order_lines"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "order_lines_insert" ON "order_lines" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("order_lines"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "order_lines_update" ON "order_lines" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("order_lines"."account_id" in (select public.member_account_ids())) WITH CHECK ("order_lines"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "order_lines_delete" ON "order_lines" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("order_lines"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "order_lines_site_select" ON "order_lines" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("order_lines"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "order_lines_site_insert" ON "order_lines" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("order_lines"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "orders_select" ON "orders" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("orders"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "orders_insert" ON "orders" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("orders"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "orders_update" ON "orders" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("orders"."account_id" in (select public.member_account_ids())) WITH CHECK ("orders"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "orders_delete" ON "orders" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("orders"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "orders_site_select" ON "orders" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("orders"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "orders_site_insert" ON "orders" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("orders"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "orders_site_update" ON "orders" AS PERMISSIVE FOR UPDATE TO "crm_site" USING ("orders"."account_id" = (select public.site_account_id())) WITH CHECK ("orders"."account_id" = (select public.site_account_id()));