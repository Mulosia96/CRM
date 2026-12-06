-- Fasi del lead (plan tappa 10, Task 9, speed): the move to Cliente and Cliente fedele ran once for every order,
-- so a big import or the sync of a site with thousands of orders took minutes. Now it runs once per statement,
-- on all the people and companies of the orders that became completed, with the same rules as advance_stage:
-- only forward, never who is in "Altro", only when the rule is on.
drop trigger if exists stage_from_order on public.orders;
--> statement-breakpoint
drop function if exists public.stage_from_order();
--> statement-breakpoint
create or replace function public.stage_from_orders_apply(p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  previous text := current_setting('crm.stage_reason', true);
begin
  create temporary table if not exists stage_order_keys (account_id uuid, contact_id uuid, company_id uuid) on commit drop;
  truncate stage_order_keys;
  insert into stage_order_keys
    select distinct (r->>'account_id')::uuid, (r->>'contact_id')::uuid, (r->>'company_id')::uuid from jsonb_array_elements(p_rows) r;

  perform set_config('crm.stage_reason', 'order', true);
  update contacts c set stage = 'customer'
  from (select distinct k.account_id, k.contact_id from stage_order_keys k join accounts a on a.id = k.account_id
        where k.contact_id is not null and coalesce((a.stage_rules->>'order')::boolean, true)) k
  where c.id = k.contact_id and c.account_id = k.account_id and c.stage <> 'other' and stage_rank(c.stage) < stage_rank('customer');
  update companies c set stage = 'customer'
  from (select distinct k.account_id, k.company_id from stage_order_keys k join accounts a on a.id = k.account_id
        where k.company_id is not null and coalesce((a.stage_rules->>'order')::boolean, true)) k
  where c.id = k.company_id and c.account_id = k.account_id and c.stage <> 'other' and stage_rank(c.stage) < stage_rank('customer');

  perform set_config('crm.stage_reason', 'loyal', true);
  update contacts c set stage = 'loyal'
  from (select distinct k.account_id, k.contact_id from stage_order_keys k join accounts a on a.id = k.account_id
        where k.contact_id is not null and coalesce((a.stage_rules->>'loyal')::boolean, true)) k
  where c.id = k.contact_id and c.account_id = k.account_id and c.stage <> 'other' and stage_rank(c.stage) < stage_rank('loyal')
    and (select count(*) from orders o where o.account_id = k.account_id and o.contact_id = k.contact_id and o.status = 'completed') >= 3;
  update companies c set stage = 'loyal'
  from (select distinct k.account_id, k.company_id from stage_order_keys k join accounts a on a.id = k.account_id
        where k.company_id is not null and coalesce((a.stage_rules->>'loyal')::boolean, true)) k
  where c.id = k.company_id and c.account_id = k.account_id and c.stage <> 'other' and stage_rank(c.stage) < stage_rank('loyal')
    and (select count(*) from orders o where o.account_id = k.account_id and o.company_id = k.company_id and o.status = 'completed') >= 3;

  perform set_config('crm.stage_reason', coalesce(previous, ''), true);
end
$$;
--> statement-breakpoint
revoke execute on function public.stage_from_orders_apply(jsonb) from public, anon, authenticated;
--> statement-breakpoint
create or replace function public.stage_from_orders_inserted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rows jsonb;
begin
  select jsonb_agg(jsonb_build_object('account_id', n.account_id, 'contact_id', n.contact_id, 'company_id', n.company_id))
    into rows from new_orders n where n.status = 'completed';
  if rows is not null then
    perform stage_from_orders_apply(rows);
  end if;
  return null;
end
$$;
--> statement-breakpoint
create or replace function public.stage_from_orders_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rows jsonb;
begin
  select jsonb_agg(jsonb_build_object('account_id', n.account_id, 'contact_id', n.contact_id, 'company_id', n.company_id))
    into rows from new_orders n join old_orders o on o.id = n.id
    where n.status = 'completed' and o.status is distinct from 'completed';
  if rows is not null then
    perform stage_from_orders_apply(rows);
  end if;
  return null;
end
$$;
--> statement-breakpoint
create trigger stage_from_orders_inserted after insert on public.orders
  referencing new table as new_orders
  for each statement execute function public.stage_from_orders_inserted();
--> statement-breakpoint
create trigger stage_from_orders_updated after update on public.orders
  referencing old table as old_orders new table as new_orders
  for each statement execute function public.stage_from_orders_updated();
