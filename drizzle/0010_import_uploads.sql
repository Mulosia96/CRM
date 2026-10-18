CREATE TABLE "import_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"created_by" uuid,
	"file_name" text NOT NULL,
	"kind" text NOT NULL,
	"headers" text[] NOT NULL,
	"rows" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_uploads_kind_check" CHECK ("import_uploads"."kind" in ('contact','company'))
);
--> statement-breakpoint
ALTER TABLE "import_uploads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "import_uploads" ADD CONSTRAINT "import_uploads_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_uploads" ADD CONSTRAINT "import_uploads_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "import_uploads_select" ON "import_uploads" AS PERMISSIVE FOR SELECT TO "authenticated" USING (public.is_member("import_uploads"."account_id"));--> statement-breakpoint
CREATE POLICY "import_uploads_insert" ON "import_uploads" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (public.is_member("import_uploads"."account_id"));--> statement-breakpoint
CREATE POLICY "import_uploads_update" ON "import_uploads" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (public.is_member("import_uploads"."account_id")) WITH CHECK (public.is_member("import_uploads"."account_id"));--> statement-breakpoint
CREATE POLICY "import_uploads_delete" ON "import_uploads" AS PERMISSIVE FOR DELETE TO "authenticated" USING (public.is_member("import_uploads"."account_id"));