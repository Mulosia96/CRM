-- Trigram search for names, emails and phones.
create extension if not exists pg_trgm with schema extensions;
--> statement-breakpoint

-- Keeps updated_at current on every UPDATE (used to detect edits made after a bulk operation).
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
