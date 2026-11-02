ALTER TABLE "memberships" DROP CONSTRAINT "memberships_role_check";--> statement-breakpoint
ALTER TABLE "memberships" ALTER COLUMN "role_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" DROP COLUMN "role";--> statement-breakpoint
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
  insert into public.memberships (account_id, user_id, role_id)
    select new_id, auth.uid(), r.id from public.roles r where r.account_id = new_id and r.preset = 'titolare';
  return new_id;
end;
$$;
