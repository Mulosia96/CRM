-- Requests coming from connected sites run as this role (see withSiteDb):
-- RLS policies "to crm_site" allow only the rows of the account of the site key.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'crm_site') then
    create role crm_site nologin;
  end if;
end
$$;
--> statement-breakpoint
grant crm_site to postgres;
--> statement-breakpoint
grant usage on schema public to crm_site;
--> statement-breakpoint
-- Grants on tables are explicit and listed per table in later migrations.

-- Account of the current site request, set by withSiteDb with set_config('app.site_account', …, true).
create or replace function public.site_account_id()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('app.site_account', true), '')::uuid
$$;
--> statement-breakpoint
grant execute on function public.site_account_id() to crm_site;
