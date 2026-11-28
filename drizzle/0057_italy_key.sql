-- The normalized key of a province name ("Forlì-Cesena" -> "forli cesena"), immutable so the planner inlines it
-- and joins italy_province_keys once per row (plan tappa 6, Task 13: region reports under 2 seconds).
create or replace function public.italy_key(p text) returns text language sql immutable parallel safe as $$
  select pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.translate(p, 'àáâäèéêëìíîïòóôöùúûüÀÁÂÄÈÉÊËÌÍÎÏÒÓÔÖÙÚÛÜ', 'aaaaeeeeiiiioooouuuuAAAAEEEEIIIIOOOOUUUU')), '[^a-z]+', ' ', 'g'))
$$;
--> statement-breakpoint
create or replace function public.italy_province(p text) returns text language sql stable parallel safe set search_path = public as $$
  select k.code from public.italy_province_keys k where k.key = public.italy_key(p)
$$;
--> statement-breakpoint
grant execute on function public.italy_key(text) to authenticated, crm_mail;
