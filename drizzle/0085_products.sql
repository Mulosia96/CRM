CREATE TABLE "price_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_lists_name_check" CHECK (length(trim("price_lists"."name")) between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "price_lists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "product_prices" (
	"account_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"price_list_id" uuid NOT NULL,
	"unit_price_cents" integer NOT NULL,
	CONSTRAINT "product_prices_item_id_price_list_id_pk" PRIMARY KEY("item_id","price_list_id"),
	CONSTRAINT "product_prices_price_check" CHECK ("product_prices"."unit_price_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "product_prices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "price_list_id" uuid;--> statement-breakpoint
ALTER TABLE "order_lines" ADD COLUMN "product_id" uuid;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD COLUMN "image_path" text;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD COLUMN "cost_cents" integer;--> statement-breakpoint
ALTER TABLE "price_lists" ADD CONSTRAINT "price_lists_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_item_id_catalog_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."catalog_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_price_list_id_price_lists_id_fk" FOREIGN KEY ("price_list_id") REFERENCES "public"."price_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "price_lists_name_idx" ON "price_lists" USING btree ("account_id",lower("name"));--> statement-breakpoint
CREATE INDEX "product_prices_list_idx" ON "product_prices" USING btree ("price_list_id");--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_product_id_catalog_items_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."catalog_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_lines_product_idx" ON "order_lines" USING btree ("account_id","product_id") WHERE "order_lines"."product_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "catalog_items_code_idx" ON "catalog_items" USING btree ("account_id",lower("code")) WHERE "catalog_items"."code" is not null;--> statement-breakpoint
CREATE INDEX "catalog_items_category_idx" ON "catalog_items" USING btree ("account_id","category");--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_cost_check" CHECK ("catalog_items"."cost_cents" is null or "catalog_items"."cost_cents" >= 0);--> statement-breakpoint
CREATE POLICY "price_lists_select" ON "price_lists" AS PERMISSIVE FOR SELECT TO "authenticated" USING (("price_lists"."account_id" in (select public.permitted_account_ids('products', 'view')) or "price_lists"."account_id" in (select public.permitted_account_ids('sales', 'view')) or "price_lists"."account_id" in (select public.permitted_account_ids('orders', 'edit')) or "price_lists"."account_id" in (select public.permitted_account_ids('loyalty_desk', 'edit'))));--> statement-breakpoint
CREATE POLICY "price_lists_insert" ON "price_lists" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("price_lists"."account_id" in (select public.permitted_account_ids('products', 'edit')));--> statement-breakpoint
CREATE POLICY "price_lists_update" ON "price_lists" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("price_lists"."account_id" in (select public.permitted_account_ids('products', 'edit'))) WITH CHECK ("price_lists"."account_id" in (select public.permitted_account_ids('products', 'edit')));--> statement-breakpoint
CREATE POLICY "price_lists_delete" ON "price_lists" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("price_lists"."account_id" in (select public.permitted_account_ids('products', 'edit')));--> statement-breakpoint
CREATE POLICY "product_prices_select" ON "product_prices" AS PERMISSIVE FOR SELECT TO "authenticated" USING (("product_prices"."account_id" in (select public.permitted_account_ids('products', 'view')) or "product_prices"."account_id" in (select public.permitted_account_ids('sales', 'view')) or "product_prices"."account_id" in (select public.permitted_account_ids('orders', 'edit')) or "product_prices"."account_id" in (select public.permitted_account_ids('loyalty_desk', 'edit'))));--> statement-breakpoint
CREATE POLICY "product_prices_insert" ON "product_prices" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("product_prices"."account_id" in (select public.permitted_account_ids('products', 'edit')));--> statement-breakpoint
CREATE POLICY "product_prices_update" ON "product_prices" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("product_prices"."account_id" in (select public.permitted_account_ids('products', 'edit'))) WITH CHECK ("product_prices"."account_id" in (select public.permitted_account_ids('products', 'edit')));--> statement-breakpoint
CREATE POLICY "product_prices_delete" ON "product_prices" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("product_prices"."account_id" in (select public.permitted_account_ids('products', 'edit')));--> statement-breakpoint
ALTER POLICY "catalog_items_select" ON "catalog_items" TO authenticated USING (("catalog_items"."account_id" in (select public.permitted_account_ids('products', 'view')) or "catalog_items"."account_id" in (select public.permitted_account_ids('sales', 'view')) or "catalog_items"."account_id" in (select public.permitted_account_ids('orders', 'edit')) or "catalog_items"."account_id" in (select public.permitted_account_ids('loyalty_desk', 'edit'))));--> statement-breakpoint
ALTER POLICY "catalog_items_insert" ON "catalog_items" TO authenticated WITH CHECK ("catalog_items"."account_id" in (select public.permitted_account_ids('products', 'edit')));--> statement-breakpoint
ALTER POLICY "catalog_items_update" ON "catalog_items" TO authenticated USING ("catalog_items"."account_id" in (select public.permitted_account_ids('products', 'edit'))) WITH CHECK ("catalog_items"."account_id" in (select public.permitted_account_ids('products', 'edit')));--> statement-breakpoint
ALTER POLICY "catalog_items_delete" ON "catalog_items" TO authenticated USING ("catalog_items"."account_id" in (select public.permitted_account_ids('products', 'edit')));