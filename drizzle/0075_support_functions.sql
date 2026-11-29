-- Support access (plan tappa 8, Task 8): while an owner's grant lasts, the platform admins work in the account like a
-- member with the "Assistenza" role: they see everything, they do not export and do not delete.

-- Accounts the current user reaches as support right now.
create or replace function public.support_account_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select g.account_id from public.support_grants g
  where g.expires_at > now() and g.revoked_at is null
    and exists (select 1 from public.platform_admins p where p.user_id = auth.uid())
$$;
--> statement-breakpoint
revoke execute on function public.support_account_ids() from public, anon;
--> statement-breakpoint
grant execute on function public.support_account_ids() to authenticated;
--> statement-breakpoint

create or replace function public.member_account_ids()
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
    select m.account_id from public.memberships m where m.user_id = auth.uid()
    union
    select s from public.support_account_ids() s;
end;
$$;
--> statement-breakpoint

create or replace function public.writable_member_account_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.account_id from public.memberships m
  where m.user_id = auth.uid() and public.account_writable(m.account_id)
  union
  select s from public.support_account_ids() s where public.account_writable(s)
$$;
--> statement-breakpoint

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
      and (r.preset = 'titolare' or coalesce(r.permissions -> area, '[]'::jsonb) ? action)
      and (action in ('view', 'export') or public.account_writable(m.account_id))
    union
    -- The support: everything but exporting and deleting.
    select s from public.support_account_ids() s
    where action not in ('export', 'delete') and (action = 'view' or public.account_writable(s));
end;
$$;
--> statement-breakpoint

-- Every write of the support goes in the register of the account, at most one line per table and minute.
create or replace function public.log_support_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  acc uuid;
begin
  if auth.uid() is null or not exists (select 1 from public.platform_admins p where p.user_id = auth.uid()) then
    return null;
  end if;
  acc := case when tg_op = 'DELETE' then old.account_id else new.account_id end;
  -- An admin who is a member of the account works there as themselves.
  if exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.account_id = acc) then
    return null;
  end if;
  if not exists (
    select 1 from public.audit_log a
    where a.account_id = acc and a.actor_user_id = auth.uid() and a.action = 'support_access_used'
      and a.details ->> 'table' = tg_table_name and a.created_at > now() - interval '1 minute'
  ) then
    insert into public.audit_log (account_id, actor_user_id, action, details)
    values (acc, auth.uid(), 'support_access_used', jsonb_build_object('table', tg_table_name, 'op', lower(tg_op)));
  end if;
  return null;
end;
$$;
--> statement-breakpoint
do $$
declare
  t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'account_id'
      and c.table_name not in ('audit_log', 'support_grants', 'billing_events', 'deleted_accounts', 'held_site_requests')
  loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.log_support_write()', t || '_support_write', t);
  end loop;
end;
$$;
--> statement-breakpoint

-- The support opens the account: one line in the register per hour.
create or replace function public.support_enter(account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if account not in (select public.support_account_ids()) then return; end if;
  if not exists (
    select 1 from public.audit_log a
    where a.account_id = account and a.actor_user_id = auth.uid() and a.action = 'support_access_used'
      and a.details ? 'entered' and a.created_at > now() - interval '1 hour'
  ) then
    insert into public.audit_log (account_id, actor_user_id, action, details) values (account, auth.uid(), 'support_access_used', '{"entered": true}');
  end if;
end;
$$;
--> statement-breakpoint
revoke execute on function public.support_enter(uuid) from public, anon;
--> statement-breakpoint
grant execute on function public.support_enter(uuid) to authenticated;
