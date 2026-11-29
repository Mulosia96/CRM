CREATE TABLE "held_site_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"target" text,
	"site_key_id" uuid,
	"body" jsonb NOT NULL,
	"reason" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "held_site_requests_kind_check" CHECK ("held_site_requests"."kind" in ('contact','order','order_update','enroll','birthday','form'))
);
--> statement-breakpoint
ALTER TABLE "held_site_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "held_site_requests" ADD CONSTRAINT "held_site_requests_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "held_site_requests" ADD CONSTRAINT "held_site_requests_site_key_id_site_keys_id_fk" FOREIGN KEY ("site_key_id") REFERENCES "public"."site_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "held_site_requests_account_idx" ON "held_site_requests" USING btree ("account_id","received_at");--> statement-breakpoint
CREATE POLICY "held_site_requests_select" ON "held_site_requests" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("held_site_requests"."account_id" in (select public.owner_account_ids()));--> statement-breakpoint
CREATE POLICY "held_site_requests_delete" ON "held_site_requests" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("held_site_requests"."account_id" in (select public.owner_account_ids()));--> statement-breakpoint
CREATE POLICY "held_site_requests_site_insert" ON "held_site_requests" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("held_site_requests"."account_id" = (select public.site_account_id()));--> statement-breakpoint
-- Sites put aside what arrives while the account is read-only or over its limit (RLS keeps it to the key's account).
grant insert on public.held_site_requests to crm_site;
