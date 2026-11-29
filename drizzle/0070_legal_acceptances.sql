CREATE TABLE "legal_acceptances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"user_id" uuid,
	"document" text NOT NULL,
	"version" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legal_acceptances_document_check" CHECK ("legal_acceptances"."document" in ('terms','dpa'))
);
--> statement-breakpoint
ALTER TABLE "legal_acceptances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "legal_acceptances" ADD CONSTRAINT "legal_acceptances_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_acceptances" ADD CONSTRAINT "legal_acceptances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "legal_acceptances_account_idx" ON "legal_acceptances" USING btree ("account_id","document","version");--> statement-breakpoint
CREATE POLICY "legal_acceptances_select" ON "legal_acceptances" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("legal_acceptances"."account_id" in (select public.owner_account_ids()));--> statement-breakpoint
CREATE POLICY "legal_acceptances_insert" ON "legal_acceptances" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("legal_acceptances"."account_id" in (select public.owner_account_ids()) and "legal_acceptances"."user_id" = (select auth.uid()));