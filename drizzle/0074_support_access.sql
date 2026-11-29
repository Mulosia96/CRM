CREATE TABLE "platform_admins" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "platform_admins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"granted_by" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "support_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_admins" ADD CONSTRAINT "platform_admins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_grants" ADD CONSTRAINT "support_grants_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_grants" ADD CONSTRAINT "support_grants_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "support_grants_account_idx" ON "support_grants" USING btree ("account_id","expires_at");--> statement-breakpoint
CREATE POLICY "platform_admins_select" ON "platform_admins" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("platform_admins"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "support_grants_select" ON "support_grants" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("support_grants"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "support_grants_insert" ON "support_grants" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("support_grants"."account_id" in (select public.owner_account_ids()));--> statement-breakpoint
CREATE POLICY "support_grants_update" ON "support_grants" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("support_grants"."account_id" in (select public.owner_account_ids())) WITH CHECK ("support_grants"."account_id" in (select public.owner_account_ids()));