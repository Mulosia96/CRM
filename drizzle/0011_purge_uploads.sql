-- Daily cleanup, now also for import files left half-way (older than one day).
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

  delete from public.import_uploads where created_at < now() - interval '1 day';
end;
$$;
