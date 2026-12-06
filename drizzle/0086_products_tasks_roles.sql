-- New areas of permission (plan tappa 10): Prodotti and Attività del team. The preset roles of new accounts get them
-- (same values as PRESETS in features/members/permissions.ts); roles already saved get them as the plan says:
-- products like the sales permissions they had (or only view with orders), tasks view and edit (view only for
-- the read-only role). Then the listino of a company and the plan switch for purchase cost and price lists.
create or replace function public.create_preset_roles(account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.roles (account_id, name, preset, permissions) values
    (account, 'Titolare', 'titolare', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"sales":["view","edit","delete","export","send"],"products":["view","edit","delete","export"],"tasks":["view","edit","delete"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Responsabile', 'responsabile', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"sales":["view","edit","delete","export","send"],"products":["view","edit","delete","export"],"tasks":["view","edit","delete"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Collaboratore', 'collaboratore', '{"contacts":["view","edit"],"segments":["view","edit","delete"],"orders":["view","edit"],"sales":["view","edit","send"],"products":["view","edit"],"tasks":["view","edit"],"loyalty_desk":["view","edit"],"loyalty_rules":["view"],"campaigns":["view","edit","delete","send"],"lists":["view","edit","delete"],"automations":["view","edit"],"reports":["view"],"sites":["view"],"settings":["view"]}'::jsonb),
    (account, 'Cassa / banco', 'cassa', '{"contacts":["view","edit"],"orders":["view","edit"],"loyalty_desk":["view","edit"],"products":["view"],"tasks":["view","edit"]}'::jsonb),
    (account, 'Marketing', 'marketing', '{"contacts":["view","edit","export"],"segments":["view","edit","delete","export"],"lists":["view","edit","delete","export"],"reports":["view","edit","delete","export"],"campaigns":["view","edit","delete","export","send"],"automations":["view","edit","delete","send"],"products":["view"],"tasks":["view","edit"]}'::jsonb),
    (account, 'Solo lettura', 'sola_lettura', '{"contacts":["view"],"segments":["view"],"orders":["view"],"sales":["view"],"products":["view"],"tasks":["view"],"loyalty_desk":["view"],"loyalty_rules":["view"],"campaigns":["view"],"lists":["view"],"automations":["view"],"reports":["view"],"sites":["view"],"settings":["view"]}'::jsonb)
  on conflict do nothing;
end;
$$;
--> statement-breakpoint
revoke execute on function public.create_preset_roles(uuid) from public, anon, authenticated;
--> statement-breakpoint
update public.roles r set permissions = r.permissions || jsonb_build_object(
    'products',
    case
      when r.preset in ('titolare', 'responsabile') then '["view","edit","delete","export"]'::jsonb
      when r.permissions ? 'sales' then (
        select coalesce(jsonb_agg(a order by a), '[]'::jsonb) from jsonb_array_elements_text(r.permissions -> 'sales') a
        where a in ('view', 'edit', 'delete', 'export')
      )
      when coalesce(r.permissions -> 'orders', '[]'::jsonb) ? 'view' or coalesce(r.permissions -> 'loyalty_desk', '[]'::jsonb) ? 'view' then '["view"]'::jsonb
      else '[]'::jsonb
    end,
    'tasks',
    case
      when r.preset in ('titolare', 'responsabile') then '["view","edit","delete"]'::jsonb
      when r.preset = 'sola_lettura' then '["view"]'::jsonb
      else '["view","edit"]'::jsonb
    end
  )
where not (r.permissions ? 'products');
--> statement-breakpoint
update public.roles set permissions = permissions - 'products' where permissions -> 'products' = '[]'::jsonb;
--> statement-breakpoint
alter table public.companies add constraint companies_price_list_id_price_lists_id_fk
  foreign key (price_list_id) references public.price_lists(id) on delete set null;
--> statement-breakpoint
update public.plans set limits = limits || jsonb_build_object('productPricing', key <> 'base') where not (limits ? 'productPricing');
--> statement-breakpoint
create trigger price_lists_support_write after insert or update or delete on public.price_lists
for each row execute function public.log_support_write();
--> statement-breakpoint
create trigger product_prices_support_write after insert or update or delete on public.product_prices
for each row execute function public.log_support_write();
