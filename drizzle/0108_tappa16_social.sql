CREATE TABLE "social_post_media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"name" text NOT NULL,
	"path" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"width" integer,
	"height" integer,
	"position" integer DEFAULT 0 NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_post_media_name_check" CHECK (length(trim("social_post_media"."name")) between 1 and 200),
	CONSTRAINT "social_post_media_size_check" CHECK ("social_post_media"."size" between 1 and 104857600),
	CONSTRAINT "social_post_media_type_check" CHECK ("social_post_media"."content_type" in ('image/jpeg', 'image/png', 'image/webp', 'video/mp4'))
);
--> statement-breakpoint
ALTER TABLE "social_post_media" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "social_post_visits" (
	"account_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"day" date NOT NULL,
	"channel" text NOT NULL,
	"visits" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "social_post_visits_post_id_day_channel_pk" PRIMARY KEY("post_id","day","channel")
);
--> statement-breakpoint
ALTER TABLE "social_post_visits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "social_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"title" text NOT NULL,
	"channels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"channel_texts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"link" text,
	"landing_page_id" uuid,
	"scheduled_at" timestamp with time zone,
	"status" text DEFAULT 'draft' NOT NULL,
	"owner_user_id" uuid,
	"event_id" uuid,
	"occasion_key" text,
	"occasion_name" text,
	"occasion_date" date,
	"product_id" uuid,
	"reminded_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"published_by" uuid,
	"published_urls" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"note" text,
	"stats" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_posts_title_check" CHECK (length(trim("social_posts"."title")) between 1 and 160),
	CONSTRAINT "social_posts_body_check" CHECK (length("social_posts"."body") <= 10000),
	CONSTRAINT "social_posts_status_check" CHECK ("social_posts"."status" in ('draft', 'scheduled', 'published', 'skipped')),
	CONSTRAINT "social_posts_channels_check" CHECK (jsonb_typeof("social_posts"."channels") = 'array' and jsonb_array_length("social_posts"."channels") <= 6),
	CONSTRAINT "social_posts_scheduled_check" CHECK ("social_posts"."status" = 'draft' or "social_posts"."scheduled_at" is not null),
	CONSTRAINT "social_posts_link_check" CHECK ("social_posts"."link" is null or length("social_posts"."link") <= 2000),
	CONSTRAINT "social_posts_note_check" CHECK ("social_posts"."note" is null or length("social_posts"."note") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "social_posts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "social_post_media" ADD CONSTRAINT "social_post_media_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_media" ADD CONSTRAINT "social_post_media_post_id_social_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_media" ADD CONSTRAINT "social_post_media_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_visits" ADD CONSTRAINT "social_post_visits_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_visits" ADD CONSTRAINT "social_post_visits_post_id_social_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_landing_page_id_landing_pages_id_fk" FOREIGN KEY ("landing_page_id") REFERENCES "public"."landing_pages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_product_id_catalog_items_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."catalog_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "social_post_media_path_idx" ON "social_post_media" USING btree ("path");--> statement-breakpoint
CREATE INDEX "social_post_media_post_idx" ON "social_post_media" USING btree ("account_id","post_id","position");--> statement-breakpoint
CREATE INDEX "social_post_visits_account_idx" ON "social_post_visits" USING btree ("account_id","day");--> statement-breakpoint
CREATE INDEX "social_posts_account_idx" ON "social_posts" USING btree ("account_id","scheduled_at");--> statement-breakpoint
CREATE INDEX "social_posts_due_idx" ON "social_posts" USING btree ("scheduled_at") WHERE "social_posts"."status" = 'scheduled' and "social_posts"."reminded_at" is null;--> statement-breakpoint
CREATE INDEX "social_posts_event_idx" ON "social_posts" USING btree ("account_id","event_id");--> statement-breakpoint
CREATE INDEX "social_posts_product_idx" ON "social_posts" USING btree ("account_id","product_id");--> statement-breakpoint
CREATE INDEX "social_posts_page_idx" ON "social_posts" USING btree ("account_id","landing_page_id");--> statement-breakpoint
CREATE POLICY "social_post_media_select" ON "social_post_media" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("social_post_media"."account_id" in (select public.permitted_account_ids('social', 'view')));--> statement-breakpoint
CREATE POLICY "social_post_media_insert" ON "social_post_media" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("social_post_media"."account_id" in (select public.permitted_account_ids('social', 'edit')));--> statement-breakpoint
CREATE POLICY "social_post_media_update" ON "social_post_media" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("social_post_media"."account_id" in (select public.permitted_account_ids('social', 'edit'))) WITH CHECK ("social_post_media"."account_id" in (select public.permitted_account_ids('social', 'edit')));--> statement-breakpoint
CREATE POLICY "social_post_media_delete" ON "social_post_media" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("social_post_media"."account_id" in (select public.permitted_account_ids('social', 'edit')));--> statement-breakpoint
CREATE POLICY "social_post_media_mail_select" ON "social_post_media" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("social_post_media"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "social_post_visits_select" ON "social_post_visits" AS PERMISSIVE FOR SELECT TO "authenticated" USING (("social_post_visits"."account_id" in (select public.permitted_account_ids('social', 'view')) or "social_post_visits"."account_id" in (select public.permitted_account_ids('reports', 'view'))));--> statement-breakpoint
CREATE POLICY "social_post_visits_insert" ON "social_post_visits" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("social_post_visits"."account_id" in (select public.permitted_account_ids('social', 'edit')));--> statement-breakpoint
CREATE POLICY "social_post_visits_update" ON "social_post_visits" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("social_post_visits"."account_id" in (select public.permitted_account_ids('social', 'edit'))) WITH CHECK ("social_post_visits"."account_id" in (select public.permitted_account_ids('social', 'edit')));--> statement-breakpoint
CREATE POLICY "social_post_visits_delete" ON "social_post_visits" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("social_post_visits"."account_id" in (select public.permitted_account_ids('social', 'edit')));--> statement-breakpoint
CREATE POLICY "social_post_visits_site_select" ON "social_post_visits" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("social_post_visits"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "social_post_visits_site_insert" ON "social_post_visits" AS PERMISSIVE FOR INSERT TO "crm_site" WITH CHECK ("social_post_visits"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "social_post_visits_site_update" ON "social_post_visits" AS PERMISSIVE FOR UPDATE TO "crm_site" USING ("social_post_visits"."account_id" = (select public.site_account_id())) WITH CHECK ("social_post_visits"."account_id" = (select public.site_account_id()));--> statement-breakpoint
CREATE POLICY "social_posts_select" ON "social_posts" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("social_posts"."account_id" in (select public.permitted_account_ids('social', 'view')));--> statement-breakpoint
CREATE POLICY "social_posts_insert" ON "social_posts" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("social_posts"."account_id" in (select public.permitted_account_ids('social', 'edit')));--> statement-breakpoint
CREATE POLICY "social_posts_update" ON "social_posts" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("social_posts"."account_id" in (select public.permitted_account_ids('social', 'edit'))) WITH CHECK ("social_posts"."account_id" in (select public.permitted_account_ids('social', 'edit')));--> statement-breakpoint
CREATE POLICY "social_posts_delete" ON "social_posts" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("social_posts"."account_id" in (select public.permitted_account_ids('social', 'edit')));--> statement-breakpoint
CREATE POLICY "social_posts_mail_select" ON "social_posts" AS PERMISSIVE FOR SELECT TO "crm_mail" USING ("social_posts"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "social_posts_mail_update" ON "social_posts" AS PERMISSIVE FOR UPDATE TO "crm_mail" USING ("social_posts"."account_id" = (select public.mail_account_id())) WITH CHECK ("social_posts"."account_id" = (select public.mail_account_id()));--> statement-breakpoint
CREATE POLICY "social_posts_site_select" ON "social_posts" AS PERMISSIVE FOR SELECT TO "crm_site" USING ("social_posts"."account_id" = (select public.site_account_id()));