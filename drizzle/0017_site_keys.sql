CREATE TABLE "site_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "site_keys_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
ALTER TABLE "site_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "site_keys" ADD CONSTRAINT "site_keys_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_keys" ADD CONSTRAINT "site_keys_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_keys_account_idx" ON "site_keys" USING btree ("account_id");--> statement-breakpoint
CREATE POLICY "contacts_site_select" ON "contacts" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("contacts"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "contacts_site_insert" ON "contacts" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("contacts"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "contacts_site_update" ON "contacts" AS PERMISSIVE FOR UPDATE TO "crm_site" USING ("contacts"."account_id" = (select public.site_account_id())) WITH CHECK ("contacts"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "site_keys_select" ON "site_keys" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("site_keys"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "site_keys_insert" ON "site_keys" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("site_keys"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "site_keys_update" ON "site_keys" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("site_keys"."account_id" in (select public.member_account_ids())) WITH CHECK ("site_keys"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "site_keys_delete" ON "site_keys" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("site_keys"."account_id" in (select public.member_account_ids()));