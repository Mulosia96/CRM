-- Sales (tappa 7): rights of the email worker, updated_at, the 'sales' area in the ready-made roles,
-- and the starting pipeline "Vendite" for every account (design §5.11).
grant select on public.sales_pipelines, public.sales_stages, public.deals, public.quote_lines to crm_mail;
--> statement-breakpoint
grant select, update on public.quotes to crm_mail;
--> statement-breakpoint
grant select, insert on public.reminders to crm_mail;
--> statement-breakpoint
create trigger deals_set_updated_at before update on public.deals for each row execute function public.set_updated_at();
--> statement-breakpoint
create trigger catalog_items_set_updated_at before update on public.catalog_items for each row execute function public.set_updated_at();
--> statement-breakpoint
create trigger quotes_set_updated_at before update on public.quotes for each row execute function public.set_updated_at();
--> statement-breakpoint
create trigger reminders_set_updated_at before update on public.reminders for each row execute function public.set_updated_at();
--> statement-breakpoint

-- Ready-made roles: same permissions as PRESETS in src/features/members/permissions.ts.
create or replace function public.create_preset_roles(account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.roles (account_id, name, preset, permissions) values
    (account, 'Titolare', 'titolare', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"sales":["view","edit","delete","export","send"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Responsabile', 'responsabile', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"sales":["view","edit","delete","export","send"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Collaboratore', 'collaboratore', '{"contacts":["view","edit"],"segments":["view","edit","delete"],"orders":["view","edit"],"sales":["view","edit","send"],"loyalty_desk":["view","edit"],"loyalty_rules":["view"],"campaigns":["view","edit","delete","send"],"lists":["view","edit","delete"],"automations":["view","edit"],"reports":["view"],"sites":["view"],"settings":["view"]}'::jsonb),
    (account, 'Cassa / banco', 'cassa', '{"contacts":["view","edit"],"orders":["view","edit"],"loyalty_desk":["view","edit"]}'::jsonb),
    (account, 'Marketing', 'marketing', '{"contacts":["view","edit","export"],"segments":["view","edit","delete","export"],"lists":["view","edit","delete","export"],"reports":["view","edit","delete","export"],"campaigns":["view","edit","delete","export","send"],"automations":["view","edit","delete","send"]}'::jsonb),
    (account, 'Solo lettura', 'sola_lettura', '{"contacts":["view"],"segments":["view"],"orders":["view"],"sales":["view"],"loyalty_desk":["view"],"loyalty_rules":["view"],"campaigns":["view"],"lists":["view"],"automations":["view"],"reports":["view"],"sites":["view"],"settings":["view"]}'::jsonb)
  on conflict do nothing;
end;
$$;
--> statement-breakpoint
update public.roles set permissions = permissions || '{"sales":["view", "edit", "delete", "export", "send"]}'::jsonb where preset = 'titolare';
update public.roles set permissions = permissions || '{"sales":["view", "edit", "delete", "export", "send"]}'::jsonb where preset = 'responsabile';
update public.roles set permissions = permissions || '{"sales":["view", "edit", "send"]}'::jsonb where preset = 'collaboratore';
update public.roles set permissions = permissions || '{"sales":["view"]}'::jsonb where preset = 'sola_lettura';
--> statement-breakpoint

create or replace function public.create_sales_pipeline(account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p uuid;
begin
  if exists (select 1 from public.sales_pipelines where account_id = account) then
    return;
  end if;
  insert into public.sales_pipelines (account_id, name, position) values (account, 'Vendite', 0) returning id into p;
  insert into public.sales_stages (account_id, pipeline_id, name, position, kind, probability) values
    (account, p, 'Nuovo contatto', 0, 'open', 10),
    (account, p, 'Preventivo inviato', 1, 'open', 40),
    (account, p, 'In trattativa', 2, 'open', 70),
    (account, p, 'Vinta', 3, 'won', 100),
    (account, p, 'Persa', 4, 'lost', 0);
end;
$$;
--> statement-breakpoint
revoke execute on function public.create_sales_pipeline(uuid) from public, anon, authenticated;
--> statement-breakpoint
create or replace function public.accounts_create_sales_pipeline()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.create_sales_pipeline(new.id);
  return new;
end;
$$;
--> statement-breakpoint
create trigger accounts_create_sales_pipeline after insert on public.accounts
  for each row execute function public.accounts_create_sales_pipeline();
--> statement-breakpoint
select public.create_sales_pipeline(a.id) from public.accounts a;
