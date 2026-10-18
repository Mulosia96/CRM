CREATE TABLE "segment_members" (
	"segment_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"entity_id" uuid NOT NULL,
	CONSTRAINT "segment_members_segment_id_entity_id_pk" PRIMARY KEY("segment_id","entity_id")
);
--> statement-breakpoint
ALTER TABLE "segment_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"object_type" text NOT NULL,
	"kind" text NOT NULL,
	"definition" jsonb,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "segments_object_type_check" CHECK ("segments"."object_type" in ('contact','company')),
	CONSTRAINT "segments_kind_check" CHECK ("segments"."kind" in ('dynamic','static'))
);
--> statement-breakpoint
ALTER TABLE "segments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "segment_members" ADD CONSTRAINT "segment_members_segment_id_segments_id_fk" FOREIGN KEY ("segment_id") REFERENCES "public"."segments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segment_members" ADD CONSTRAINT "segment_members_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segments" ADD CONSTRAINT "segments_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segments" ADD CONSTRAINT "segments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "segments_account_idx" ON "segments" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "companies_account_city_idx" ON "companies" USING btree ("account_id",lower(("address" ->> 'city')));--> statement-breakpoint
CREATE INDEX "contacts_account_city_idx" ON "contacts" USING btree ("account_id",lower(("address" ->> 'city')));--> statement-breakpoint
CREATE POLICY "segment_members_select" ON "segment_members" AS PERMISSIVE FOR SELECT TO "authenticated" USING (public.is_member("segment_members"."account_id"));--> statement-breakpoint
CREATE POLICY "segment_members_insert" ON "segment_members" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (public.is_member("segment_members"."account_id"));--> statement-breakpoint
CREATE POLICY "segment_members_update" ON "segment_members" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (public.is_member("segment_members"."account_id")) WITH CHECK (public.is_member("segment_members"."account_id"));--> statement-breakpoint
CREATE POLICY "segment_members_delete" ON "segment_members" AS PERMISSIVE FOR DELETE TO "authenticated" USING (public.is_member("segment_members"."account_id"));--> statement-breakpoint
CREATE POLICY "segments_select" ON "segments" AS PERMISSIVE FOR SELECT TO "authenticated" USING (public.is_member("segments"."account_id"));--> statement-breakpoint
CREATE POLICY "segments_insert" ON "segments" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (public.is_member("segments"."account_id"));--> statement-breakpoint
CREATE POLICY "segments_update" ON "segments" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (public.is_member("segments"."account_id")) WITH CHECK (public.is_member("segments"."account_id"));--> statement-breakpoint
CREATE POLICY "segments_delete" ON "segments" AS PERMISSIVE FOR DELETE TO "authenticated" USING (public.is_member("segments"."account_id"));