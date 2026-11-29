-- Accounts of the current user that are not in read-only (plan tappa 8): the writes every member may do use it.
create or replace function public.writable_member_account_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.account_id from public.memberships m
  where m.user_id = auth.uid() and public.account_writable(m.account_id)
$$;
--> statement-breakpoint
revoke execute on function public.writable_member_account_ids() from public, anon;
--> statement-breakpoint
grant execute on function public.writable_member_account_ids() to authenticated;
