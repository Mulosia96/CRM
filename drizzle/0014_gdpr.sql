CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"status" text NOT NULL,
	"source" text NOT NULL,
	"notice_text" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recorded_by" uuid,
	CONSTRAINT "consents_purpose_check" CHECK ("consents"."purpose" in ('email_marketing','loyalty_profiling')),
	CONSTRAINT "consents_status_check" CHECK ("consents"."status" in ('granted','revoked'))
);
--> statement-breakpoint
ALTER TABLE "consents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "erasure_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"erased_at" timestamp with time zone DEFAULT now() NOT NULL,
	"erased_by" uuid,
	"reference" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "erasure_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erasure_log" ADD CONSTRAINT "erasure_log_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erasure_log" ADD CONSTRAINT "erasure_log_erased_by_users_id_fk" FOREIGN KEY ("erased_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consents_contact_idx" ON "consents" USING btree ("account_id","contact_id","purpose","recorded_at" DESC NULLS LAST);--> statement-breakpoint
CREATE POLICY "consents_select" ON "consents" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("consents"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "consents_insert" ON "consents" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("consents"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "consents_update" ON "consents" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("consents"."account_id" in (select public.member_account_ids())) WITH CHECK ("consents"."account_id" in (select public.member_account_ids()));--> statement-breakpoint
CREATE POLICY "erasure_log_select" ON "erasure_log" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("erasure_log"."account_id" in (select public.owner_account_ids()));--> statement-breakpoint
CREATE POLICY "erasure_log_insert" ON "erasure_log" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("erasure_log"."account_id" in (select public.owner_account_ids()));