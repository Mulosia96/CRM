-- Ready-made roles (design 2026-11-02 §4.1). The permissions are those of PRESETS in
-- src/features/members/permissions.ts; tests/integration/roles.test.ts checks they match.
create or replace function public.create_preset_roles(account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.roles (account_id, name, preset, permissions) values
    (account, 'Titolare', 'titolare', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Responsabile', 'responsabile', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Collaboratore', 'collaboratore', '{"contacts":["view","edit"],"segments":["view","edit","delete"],"orders":["view","edit"],"loyalty_desk":["view","edit"],"loyalty_rules":["view"],"campaigns":["view","edit","delete","send"],"lists":["view","edit","delete"],"automations":["view","edit"],"reports":["view"],"sites":["view"],"settings":["view"]}'::jsonb),
    (account, 'Cassa / banco', 'cassa', '{"contacts":["view","edit"],"orders":["view","edit"],"loyalty_desk":["view","edit"]}'::jsonb),
    (account, 'Marketing', 'marketing', '{"contacts":["view","edit","export"],"segments":["view","edit","delete","export"],"lists":["view","edit","delete","export"],"reports":["view","edit","delete","export"],"campaigns":["view","edit","delete","export","send"],"automations":["view","edit","delete","send"]}'::jsonb),
    (account, 'Solo lettura', 'sola_lettura', '{"contacts":["view"],"segments":["view"],"orders":["view"],"loyalty_desk":["view"],"loyalty_rules":["view"],"campaigns":["view"],"lists":["view"],"automations":["view"],"reports":["view"],"sites":["view"],"settings":["view"]}'::jsonb)
  on conflict do nothing;
end;
$$;
--> statement-breakpoint
revoke execute on function public.create_preset_roles(uuid) from public, anon, authenticated;
--> statement-breakpoint

create or replace function public.accounts_create_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.create_preset_roles(new.id);
  return new;
end;
$$;
--> statement-breakpoint
create trigger accounts_create_roles after insert on public.accounts
  for each row execute function public.accounts_create_roles();
--> statement-breakpoint

-- Existing accounts: ready-made roles, then owner → Titolare and collaborator → Collaboratore.
select public.create_preset_roles(a.id) from public.accounts a;
--> statement-breakpoint
update public.memberships m set role_id = r.id
  from public.roles r
  where r.account_id = m.account_id
    and r.preset = case m.role when 'owner' then 'titolare' else 'collaboratore' end;
--> statement-breakpoint

-- Owners are the members whose role is the ready-made Titolare.
create or replace function public.owner_account_ids()
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
    select m.account_id from public.memberships m join public.roles r on r.id = m.role_id
    where m.user_id = auth.uid() and r.preset = 'titolare';
end;
$$;
--> statement-breakpoint

create or replace function public.is_owner(account uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1 from public.memberships m join public.roles r on r.id = m.role_id
    where m.account_id = account and m.user_id = auth.uid() and r.preset = 'titolare'
  );
end;
$$;
--> statement-breakpoint

-- Accounts where the current user may do `action` on `area`: owners everywhere, the others by role.
-- Policies use "account_id in (select public.permitted_account_ids('area','action'))" (initPlan).
create or replace function public.permitted_account_ids(area text, action text)
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
    select m.account_id from public.memberships m join public.roles r on r.id = m.role_id
    where m.user_id = auth.uid()
      and (r.preset = 'titolare' or coalesce(r.permissions -> area, '[]'::jsonb) ? action);
end;
$$;
--> statement-breakpoint
revoke execute on function public.permitted_account_ids(text, text) from public, anon;
--> statement-breakpoint
grant execute on function public.permitted_account_ids(text, text) to authenticated;
--> statement-breakpoint

-- Account creation from the welcome page: the creator becomes Titolare.
create or replace function public.create_account_with_owner(name text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  insert into public.accounts (name) values (create_account_with_owner.name) returning id into new_id;
  insert into public.memberships (account_id, user_id, role, role_id)
    select new_id, auth.uid(), 'owner', r.id from public.roles r where r.account_id = new_id and r.preset = 'titolare';
  return new_id;
end;
$$;
