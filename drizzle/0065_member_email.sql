-- The email of a member of an account, for the reports (owner of a deal): auth.users is not readable by members,
-- so this returns it only when both the caller and the person belong to that account.
create or replace function public.member_email(p_account uuid, p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email from auth.users u
  where u.id = p_user
    and exists (select 1 from public.memberships m where m.account_id = p_account and m.user_id = p_user)
    and exists (select 1 from public.memberships m where m.account_id = p_account and m.user_id = auth.uid())
$$;
--> statement-breakpoint
revoke all on function public.member_email(uuid, uuid) from public;
--> statement-breakpoint
grant execute on function public.member_email(uuid, uuid) to authenticated;
