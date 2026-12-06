-- Contratti (tappa 14): the morning work of the worker reads the contracts and writes their history as crm_mail,
-- one account at a time (policies in the schema). Attachments in a private bucket, read with short signed links.
grant select, update on public.contracts to crm_mail;--> statement-breakpoint
grant select, insert on public.contract_events to crm_mail;--> statement-breakpoint
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contracts', 'contracts', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;--> statement-breakpoint
create trigger contracts_support_write after insert or update or delete on public.contracts for each row execute function public.log_support_write();--> statement-breakpoint
create trigger contract_files_support_write after insert or update or delete on public.contract_files for each row execute function public.log_support_write();--> statement-breakpoint
create trigger contract_events_support_write after insert or update or delete on public.contract_events for each row execute function public.log_support_write();--> statement-breakpoint
-- Plans (choice 8C): Base up to 10 active contracts, Pro without limit.
update public.plans set limits = limits || '{"contracts": 10}'::jsonb where key = 'base';--> statement-breakpoint
update public.plans set limits = limits || '{"contracts": null}'::jsonb where key = 'pro';--> statement-breakpoint
-- The module (choice 1A): on where the deals are on, as for who sells to companies.
update public.accounts set modules = modules || jsonb_build_object('contracts', coalesce((modules->>'sales')::boolean, false));
