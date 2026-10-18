CREATE TABLE "forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"fields" text[] NOT NULL,
	"require_consent_email" boolean DEFAULT false NOT NULL,
	"consent_text" text,
	"tag_id" uuid,
	"success_message" text DEFAULT 'Grazie! Ti ricontatteremo presto.' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forms_fields_check" CHECK ("forms"."fields" <@ array['name','email','phone','message']::text[] and cardinality("forms"."fields") > 0)
);
--> statement-breakpoint
ALTER TABLE "forms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "forms" ADD CONSTRAINT "forms_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forms" ADD CONSTRAINT "forms_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "forms_account_idx" ON "forms" USING btree ("account_id");--> statement-breakpoint
CREATE POLICY "entity_tags_site_select" ON "entity_tags" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("entity_tags"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "entity_tags_site_insert" ON "entity_tags" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("entity_tags"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "forms_select" ON "forms" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("forms"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "forms_insert" ON "forms" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("forms"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "forms_update" ON "forms" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("forms"."account_id" in (select public.member_account_ids())) WITH CHECK ("forms"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "forms_delete" ON "forms" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("forms"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "forms_site_select" ON "forms" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("forms"."account_id" = (select public.site_account_id()));