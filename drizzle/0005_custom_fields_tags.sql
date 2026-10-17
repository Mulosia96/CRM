CREATE TABLE "custom_field_defs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"object_type" text NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"type" text NOT NULL,
	"options" text[] DEFAULT '{}'::text[] NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "custom_field_defs_object_type_check" CHECK ("custom_field_defs"."object_type" in ('contact','company','deal')),
	CONSTRAINT "custom_field_defs_type_check" CHECK ("custom_field_defs"."type" in ('text','number','date','select','boolean'))
);
--> statement-breakpoint
ALTER TABLE "custom_field_defs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "entity_tags" (
	"account_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	CONSTRAINT "entity_tags_tag_id_entity_type_entity_id_pk" PRIMARY KEY("tag_id","entity_type","entity_id"),
	CONSTRAINT "entity_tags_entity_type_check" CHECK ("entity_tags"."entity_type" in ('contact','company'))
);
--> statement-breakpoint
ALTER TABLE "entity_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT 'slate' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "custom_field_defs" ADD CONSTRAINT "custom_field_defs_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_tags" ADD CONSTRAINT "entity_tags_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_tags" ADD CONSTRAINT "entity_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "custom_field_defs_key_idx" ON "custom_field_defs" USING btree ("account_id","object_type","key");--> statement-breakpoint
CREATE INDEX "entity_tags_entity_idx" ON "entity_tags" USING btree ("account_id","entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_name_idx" ON "tags" USING btree ("account_id",lower("name"));--> statement-breakpoint
CREATE POLICY "custom_field_defs_select" ON "custom_field_defs" AS PERMISSIVE FOR SELECT TO "authenticated" USING (public.is_member("custom_field_defs"."account_id"));--> statement-breakpoint
CREATE POLICY "custom_field_defs_insert" ON "custom_field_defs" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (public.is_member("custom_field_defs"."account_id"));--> statement-breakpoint
CREATE POLICY "custom_field_defs_update" ON "custom_field_defs" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (public.is_member("custom_field_defs"."account_id")) WITH CHECK (public.is_member("custom_field_defs"."account_id"));--> statement-breakpoint
CREATE POLICY "custom_field_defs_delete" ON "custom_field_defs" AS PERMISSIVE FOR DELETE TO "authenticated" USING (public.is_member("custom_field_defs"."account_id"));--> statement-breakpoint
CREATE POLICY "entity_tags_select" ON "entity_tags" AS PERMISSIVE FOR SELECT TO "authenticated" USING (public.is_member("entity_tags"."account_id"));--> statement-breakpoint
CREATE POLICY "entity_tags_insert" ON "entity_tags" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (public.is_member("entity_tags"."account_id"));--> statement-breakpoint
CREATE POLICY "entity_tags_update" ON "entity_tags" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (public.is_member("entity_tags"."account_id")) WITH CHECK (public.is_member("entity_tags"."account_id"));--> statement-breakpoint
CREATE POLICY "entity_tags_delete" ON "entity_tags" AS PERMISSIVE FOR DELETE TO "authenticated" USING (public.is_member("entity_tags"."account_id"));--> statement-breakpoint
CREATE POLICY "tags_select" ON "tags" AS PERMISSIVE FOR SELECT TO "authenticated" USING (public.is_member("tags"."account_id"));--> statement-breakpoint
CREATE POLICY "tags_insert" ON "tags" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (public.is_member("tags"."account_id"));--> statement-breakpoint
CREATE POLICY "tags_update" ON "tags" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (public.is_member("tags"."account_id")) WITH CHECK (public.is_member("tags"."account_id"));--> statement-breakpoint
CREATE POLICY "tags_delete" ON "tags" AS PERMISSIVE FOR DELETE TO "authenticated" USING (public.is_member("tags"."account_id"));