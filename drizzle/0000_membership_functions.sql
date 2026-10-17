-- Membership checks used by every RLS policy.
-- plpgsql bodies are resolved at call time, so these can be created before
-- the tables they read (the next migration creates them).

create or replace function public.is_member(account uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1 from public.memberships m
    where m.account_id = account and m.user_id = auth.uid()
  );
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
    select 1 from public.memberships m
    where m.account_id = account and m.user_id = auth.uid() and m.role = 'owner'
  );
end;
$$;
--> statement-breakpoint

-- The only way for a user to create an account: it also makes them owner.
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
  insert into public.memberships (account_id, user_id, role) values (new_id, auth.uid(), 'owner');
  return new_id;
end;
$$;
--> statement-breakpoint

revoke execute on function public.create_account_with_owner(text) from public, anon;
--> statement-breakpoint
grant execute on function public.create_account_with_owner(text) to authenticated;
