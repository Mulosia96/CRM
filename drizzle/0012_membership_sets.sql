-- Accounts of the current user, computed once per query.
-- Policies use "account_id in (select public.member_account_ids())": Postgres runs the
-- subquery once (initPlan) instead of calling a function for every row.

create or replace function public.member_account_ids()
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query select m.account_id from public.memberships m where m.user_id = auth.uid();
end;
$$;
--> statement-breakpoint

create or replace function public.owner_account_ids()
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query select m.account_id from public.memberships m where m.user_id = auth.uid() and m.role = 'owner';
end;
$$;
