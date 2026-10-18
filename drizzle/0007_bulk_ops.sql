CREATE TABLE "bulk_operation_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "bulk_operation_items_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"operation_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"before" jsonb,
	"after" jsonb
);
--> statement-breakpoint
ALTER TABLE "bulk_operation_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bulk_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"summary" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_at" timestamp with time zone,
	"item_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "bulk_operations_kind_check" CHECK ("bulk_operations"."kind" in ('import','bulk_update','bulk_delete','bulk_tag','merge','ai_edit'))
);
--> statement-breakpoint
ALTER TABLE "bulk_operations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bulk_operation_items" ADD CONSTRAINT "bulk_operation_items_operation_id_bulk_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "public"."bulk_operations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_operation_items" ADD CONSTRAINT "bulk_operation_items_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_operations" ADD CONSTRAINT "bulk_operations_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_operations" ADD CONSTRAINT "bulk_operations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bulk_operation_items_operation_idx" ON "bulk_operation_items" USING btree ("operation_id");--> statement-breakpoint
CREATE INDEX "bulk_operation_items_entity_idx" ON "bulk_operation_items" USING btree ("account_id","entity_id");--> statement-breakpoint
CREATE INDEX "bulk_operations_account_idx" ON "bulk_operations" USING btree ("account_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE POLICY "bulk_operation_items_select" ON "bulk_operation_items" AS PERMISSIVE FOR SELECT TO "authenticated" USING (public.is_member("bulk_operation_items"."account_id"));--> statement-breakpoint
CREATE POLICY "bulk_operation_items_insert" ON "bulk_operation_items" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (public.is_member("bulk_operation_items"."account_id"));--> statement-breakpoint
CREATE POLICY "bulk_operation_items_update" ON "bulk_operation_items" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (public.is_member("bulk_operation_items"."account_id")) WITH CHECK (public.is_member("bulk_operation_items"."account_id"));--> statement-breakpoint
CREATE POLICY "bulk_operation_items_delete" ON "bulk_operation_items" AS PERMISSIVE FOR DELETE TO "authenticated" USING (public.is_member("bulk_operation_items"."account_id"));--> statement-breakpoint
CREATE POLICY "bulk_operations_select" ON "bulk_operations" AS PERMISSIVE FOR SELECT TO "authenticated" USING (public.is_member("bulk_operations"."account_id"));--> statement-breakpoint
CREATE POLICY "bulk_operations_insert" ON "bulk_operations" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (public.is_member("bulk_operations"."account_id"));--> statement-breakpoint
CREATE POLICY "bulk_operations_update" ON "bulk_operations" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (public.is_member("bulk_operations"."account_id")) WITH CHECK (public.is_member("bulk_operations"."account_id"));--> statement-breakpoint
CREATE POLICY "bulk_operations_delete" ON "bulk_operations" AS PERMISSIVE FOR DELETE TO "authenticated" USING (public.is_member("bulk_operations"."account_id"));