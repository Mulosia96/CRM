-- The email worker and the public email links (pixel, click, unsubscribe, confirmation, Amazon notifications)
-- run as this role (see withMailDb): RLS policies "to crm_mail" allow only the rows of one account.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'crm_mail') then
    create role crm_mail nologin;
  end if;
end
$$;
--> statement-breakpoint
grant crm_mail to postgres;
--> statement-breakpoint
grant usage on schema public to crm_mail;
--> statement-breakpoint
-- Account of the current mail work, set by withMailDb with set_config('app.mail_account', …, true).
create or replace function public.mail_account_id()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('app.mail_account', true), '')::uuid
$$;
--> statement-breakpoint
grant execute on function public.mail_account_id() to crm_mail;
