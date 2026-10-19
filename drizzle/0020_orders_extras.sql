create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();
--> statement-breakpoint
-- Connected sites create and complete their orders (RLS limits them to the key's account).
grant select, insert, update on public.orders to crm_site;
--> statement-breakpoint
grant select, insert on public.order_lines to crm_site;
