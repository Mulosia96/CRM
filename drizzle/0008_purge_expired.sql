-- Daily cleanup: the trash keeps records for 30 days, undo data lasts 30 days.
create or replace function public.purge_expired()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cutoff timestamptz := now() - interval '30 days';
begin
  delete from public.entity_tags et
    using public.contacts c
    where et.entity_type = 'contact' and et.entity_id = c.id and c.deleted_at < cutoff;
  delete from public.timeline_events te
    using public.contacts c
    where te.entity_type = 'contact' and te.entity_id = c.id and c.deleted_at < cutoff;
  delete from public.contacts where deleted_at < cutoff;

  delete from public.entity_tags et
    using public.companies c
    where et.entity_type = 'company' and et.entity_id = c.id and c.deleted_at < cutoff;
  delete from public.timeline_events te
    using public.companies c
    where te.entity_type = 'company' and te.entity_id = c.id and c.deleted_at < cutoff;
  delete from public.companies where deleted_at < cutoff;

  delete from public.bulk_operation_items i
    using public.bulk_operations o
    where i.operation_id = o.id and o.created_at < cutoff;
end;
$$;
--> statement-breakpoint
revoke execute on function public.purge_expired() from public, anon, authenticated;
--> statement-breakpoint
create extension if not exists pg_cron;
--> statement-breakpoint
-- 01:00 UTC = 03:00 in Rome in summer, 02:00 in winter.
select cron.schedule('purge-expired', '0 1 * * *', 'select public.purge_expired()');
