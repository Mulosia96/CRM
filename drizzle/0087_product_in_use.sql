-- Prodotti (plan tappa 10, Task 4): a product used in a quote or an order is archived, not deleted. The check looks
-- at every quote and order of the account, also those the person cannot see (a salesperson without the orders area).
create or replace function public.product_in_use(p_account uuid, p_item uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_account = any (select public.permitted_account_ids('products', 'view'))
    and (
      exists (select 1 from quote_lines q where q.account_id = p_account and q.catalog_item_id = p_item)
      or exists (select 1 from order_lines o where o.account_id = p_account and o.product_id = p_item)
    )
$$;
--> statement-breakpoint
revoke execute on function public.product_in_use(uuid, uuid) from public, anon;
--> statement-breakpoint
grant execute on function public.product_in_use(uuid, uuid) to authenticated;
