CREATE TABLE "support_ticket_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"author" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_ticket_replies_author_check" CHECK ("support_ticket_replies"."author" in ('support','user'))
);
--> statement-breakpoint
ALTER TABLE "support_ticket_replies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"user_id" uuid,
	"severity" text NOT NULL,
	"message" text NOT NULL,
	"page" text,
	"tech" jsonb,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_tickets_severity_check" CHECK ("support_tickets"."severity" in ('blocking','problem','question')),
	CONSTRAINT "support_tickets_status_check" CHECK ("support_tickets"."status" in ('open','answered','closed'))
);
--> statement-breakpoint
ALTER TABLE "support_tickets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "support_ticket_replies" ADD CONSTRAINT "support_ticket_replies_ticket_id_support_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "support_ticket_replies_ticket_idx" ON "support_ticket_replies" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE INDEX "support_tickets_user_idx" ON "support_tickets" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "support_tickets_status_idx" ON "support_tickets" USING btree ("status","created_at");--> statement-breakpoint
CREATE POLICY "support_ticket_replies_select" ON "support_ticket_replies" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (select 1 from public.support_tickets s where s.id = "support_ticket_replies"."ticket_id" and s.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "support_tickets_select" ON "support_tickets" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("support_tickets"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "support_tickets_insert" ON "support_tickets" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("support_tickets"."user_id" = (select auth.uid()) and "support_tickets"."account_id" in (select public.member_account_ids()) and "support_tickets"."status" = 'open');