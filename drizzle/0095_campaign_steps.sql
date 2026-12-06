ALTER TABLE "campaigns" ADD COLUMN "kind" text DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "planned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "content_chosen" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_kind_check" CHECK ("campaigns"."kind" in ('promo','newsletter','event','greetings','other'));--> statement-breakpoint
update campaigns set kind = 'event' where event_id is not null;
--> statement-breakpoint
update campaigns set kind = 'newsletter' where automation_id is not null;
