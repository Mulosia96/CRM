CREATE TABLE "deleted_accounts" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"plan_key" text,
	"created_at" timestamp with time zone,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deleted_accounts" ENABLE ROW LEVEL SECURITY;