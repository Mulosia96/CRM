CREATE TABLE "dashboard_tiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"dashboard_id" uuid NOT NULL,
	"report_id" uuid,
	"builtin" text,
	"position" integer NOT NULL,
	"width" integer DEFAULT 6 NOT NULL,
	"height" integer DEFAULT 2 NOT NULL,
	"title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dashboard_tiles_what_check" CHECK (("dashboard_tiles"."report_id" is null) <> ("dashboard_tiles"."builtin" is null)),
	CONSTRAINT "dashboard_tiles_builtin_check" CHECK ("dashboard_tiles"."builtin" is null or "dashboard_tiles"."builtin" in ('todo','kpis','weekly')),
	CONSTRAINT "dashboard_tiles_width_check" CHECK ("dashboard_tiles"."width" in (3, 6, 9, 12)),
	CONSTRAINT "dashboard_tiles_height_check" CHECK ("dashboard_tiles"."height" between 1 and 4)
);
--> statement-breakpoint
ALTER TABLE "dashboard_tiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dashboards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'custom' NOT NULL,
	"owner_user_id" uuid,
	"visible_to" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"period" text DEFAULT '30g' NOT NULL,
	"template_key" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dashboards_kind_check" CHECK ("dashboards"."kind" in ('custom','home')),
	CONSTRAINT "dashboards_home_owner_check" CHECK ("dashboards"."kind" <> 'home' or "dashboards"."owner_user_id" is not null),
	CONSTRAINT "dashboards_name_check" CHECK (length(trim("dashboards"."name")) between 1 and 120)
);
--> statement-breakpoint
ALTER TABLE "dashboards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"spec" jsonb NOT NULL,
	"visible_to" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"template_key" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_name_check" CHECK (length(trim("reports"."name")) between 1 and 120)
);
--> statement-breakpoint
ALTER TABLE "reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dashboard_tiles" ADD CONSTRAINT "dashboard_tiles_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboard_tiles" ADD CONSTRAINT "dashboard_tiles_dashboard_id_dashboards_id_fk" FOREIGN KEY ("dashboard_id") REFERENCES "public"."dashboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboard_tiles" ADD CONSTRAINT "dashboard_tiles_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dashboard_tiles_dashboard_idx" ON "dashboard_tiles" USING btree ("dashboard_id","position");--> statement-breakpoint
CREATE INDEX "dashboard_tiles_report_idx" ON "dashboard_tiles" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "dashboards_account_idx" ON "dashboards" USING btree ("account_id","kind");--> statement-breakpoint
CREATE INDEX "reports_account_idx" ON "reports" USING btree ("account_id");--> statement-breakpoint
CREATE POLICY "dashboard_tiles_select" ON "dashboard_tiles" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("dashboard_tiles"."account_id" in (select public.permitted_account_ids('reports', 'view')) and exists (select 1 from public.dashboards d where d.id = "dashboard_tiles"."dashboard_id" and d.account_id = "dashboard_tiles"."account_id"));--> statement-breakpoint
CREATE POLICY "dashboard_tiles_insert" ON "dashboard_tiles" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("dashboard_tiles"."account_id" in (select public.permitted_account_ids('reports', 'view')) and exists (select 1 from public.dashboards d where d.id = "dashboard_tiles"."dashboard_id" and d.account_id = "dashboard_tiles"."account_id" and (case when d.kind = 'home' then d.owner_user_id = (select auth.uid())
    else d.account_id in (select public.permitted_account_ids('reports', 'edit')) end)));--> statement-breakpoint
CREATE POLICY "dashboard_tiles_update" ON "dashboard_tiles" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("dashboard_tiles"."account_id" in (select public.permitted_account_ids('reports', 'view')) and exists (select 1 from public.dashboards d where d.id = "dashboard_tiles"."dashboard_id" and d.account_id = "dashboard_tiles"."account_id" and (case when d.kind = 'home' then d.owner_user_id = (select auth.uid())
    else d.account_id in (select public.permitted_account_ids('reports', 'edit')) end))) WITH CHECK ("dashboard_tiles"."account_id" in (select public.permitted_account_ids('reports', 'view')) and exists (select 1 from public.dashboards d where d.id = "dashboard_tiles"."dashboard_id" and d.account_id = "dashboard_tiles"."account_id" and (case when d.kind = 'home' then d.owner_user_id = (select auth.uid())
    else d.account_id in (select public.permitted_account_ids('reports', 'edit')) end)));--> statement-breakpoint
CREATE POLICY "dashboard_tiles_delete" ON "dashboard_tiles" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("dashboard_tiles"."account_id" in (select public.permitted_account_ids('reports', 'view')) and exists (select 1 from public.dashboards d where d.id = "dashboard_tiles"."dashboard_id" and d.account_id = "dashboard_tiles"."account_id" and (case when d.kind = 'home' then d.owner_user_id = (select auth.uid())
    else d.account_id in (select public.permitted_account_ids('reports', 'edit')) end)));--> statement-breakpoint
CREATE POLICY "dashboards_select" ON "dashboards" AS PERMISSIVE FOR SELECT TO "authenticated" USING (case when "dashboards"."kind" = 'home' then "dashboards"."owner_user_id" = (select auth.uid()) and "dashboards"."account_id" in (select public.permitted_account_ids('reports', 'view'))
        else ("dashboards"."account_id" in (select public.permitted_account_ids('reports', 'view')) and ("dashboards"."account_id" in (select public.owner_account_ids()) or "dashboards"."created_by" = (select auth.uid())
    or exists (select 1 from public.memberships m where m.account_id = "dashboards"."account_id" and m.user_id = (select auth.uid()) and m.role_id = any("dashboards"."visible_to")))) end);--> statement-breakpoint
CREATE POLICY "dashboards_insert" ON "dashboards" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (case when "dashboards"."kind" = 'home' then "dashboards"."owner_user_id" = (select auth.uid()) and "dashboards"."account_id" in (select public.permitted_account_ids('reports', 'view'))
        else "dashboards"."account_id" in (select public.permitted_account_ids('reports', 'edit')) end);--> statement-breakpoint
CREATE POLICY "dashboards_update" ON "dashboards" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (case when "dashboards"."kind" = 'home' then "dashboards"."owner_user_id" = (select auth.uid())
        else "dashboards"."account_id" in (select public.permitted_account_ids('reports', 'edit')) and ("dashboards"."account_id" in (select public.permitted_account_ids('reports', 'view')) and ("dashboards"."account_id" in (select public.owner_account_ids()) or "dashboards"."created_by" = (select auth.uid())
    or exists (select 1 from public.memberships m where m.account_id = "dashboards"."account_id" and m.user_id = (select auth.uid()) and m.role_id = any("dashboards"."visible_to")))) end) WITH CHECK (case when "dashboards"."kind" = 'home' then "dashboards"."owner_user_id" = (select auth.uid())
        else "dashboards"."account_id" in (select public.permitted_account_ids('reports', 'edit')) end);--> statement-breakpoint
CREATE POLICY "dashboards_delete" ON "dashboards" AS PERMISSIVE FOR DELETE TO "authenticated" USING (case when "dashboards"."kind" = 'home' then "dashboards"."owner_user_id" = (select auth.uid())
        else "dashboards"."account_id" in (select public.permitted_account_ids('reports', 'delete')) and ("dashboards"."account_id" in (select public.permitted_account_ids('reports', 'view')) and ("dashboards"."account_id" in (select public.owner_account_ids()) or "dashboards"."created_by" = (select auth.uid())
    or exists (select 1 from public.memberships m where m.account_id = "dashboards"."account_id" and m.user_id = (select auth.uid()) and m.role_id = any("dashboards"."visible_to")))) end);--> statement-breakpoint
CREATE POLICY "reports_select" ON "reports" AS PERMISSIVE FOR SELECT TO "authenticated" USING (("reports"."account_id" in (select public.permitted_account_ids('reports', 'view')) and ("reports"."account_id" in (select public.owner_account_ids()) or "reports"."created_by" = (select auth.uid())
    or exists (select 1 from public.memberships m where m.account_id = "reports"."account_id" and m.user_id = (select auth.uid()) and m.role_id = any("reports"."visible_to")))));--> statement-breakpoint
CREATE POLICY "reports_insert" ON "reports" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("reports"."account_id" in (select public.permitted_account_ids('reports', 'edit')));--> statement-breakpoint
CREATE POLICY "reports_update" ON "reports" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("reports"."account_id" in (select public.permitted_account_ids('reports', 'edit')) and ("reports"."account_id" in (select public.permitted_account_ids('reports', 'view')) and ("reports"."account_id" in (select public.owner_account_ids()) or "reports"."created_by" = (select auth.uid())
    or exists (select 1 from public.memberships m where m.account_id = "reports"."account_id" and m.user_id = (select auth.uid()) and m.role_id = any("reports"."visible_to"))))) WITH CHECK ("reports"."account_id" in (select public.permitted_account_ids('reports', 'edit')));--> statement-breakpoint
CREATE POLICY "reports_delete" ON "reports" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("reports"."account_id" in (select public.permitted_account_ids('reports', 'delete')) and ("reports"."account_id" in (select public.permitted_account_ids('reports', 'view')) and ("reports"."account_id" in (select public.owner_account_ids()) or "reports"."created_by" = (select auth.uid())
    or exists (select 1 from public.memberships m where m.account_id = "reports"."account_id" and m.user_id = (select auth.uid()) and m.role_id = any("reports"."visible_to")))));