-- Table privileges of the email worker (crm_mail): RLS (policies "to crm_mail") limits every row to one account.
grant select on public.contacts, public.companies, public.contact_companies, public.custom_field_defs, public.tags, public.entity_tags,
  public.segments, public.segment_members, public.loyalty_programs, public.loyalty_rewards, public.loyalty_cards, public.loyalty_ledger,
  public.orders, public.accounts, public.forms, public.events to crm_mail;
--> statement-breakpoint
-- Consents stay append-only: the worker records unsubscriptions, spam reports and confirmations as new rows.
grant select, insert on public.consents to crm_mail;
--> statement-breakpoint
grant insert on public.timeline_events to crm_mail;
--> statement-breakpoint
grant select, insert, update on public.email_settings, public.list_subscriptions to crm_mail;
--> statement-breakpoint
grant select on public.mailing_lists to crm_mail;
--> statement-breakpoint
grant select, update on public.campaigns to crm_mail;
--> statement-breakpoint
grant select, insert, update, delete on public.email_messages to crm_mail;
--> statement-breakpoint
grant select, insert on public.email_suppressions to crm_mail;
--> statement-breakpoint
-- The site form subscribes people to a list and queues the confirmation email (policies limit it to kind 'confirm').
grant select on public.mailing_lists to crm_site;
--> statement-breakpoint
grant select, insert, update on public.list_subscriptions to crm_site;
--> statement-breakpoint
grant insert on public.email_messages to crm_site;
--> statement-breakpoint
-- The suspension of the sends is set and cleared only by the system (worker, Simone), never by a user of the account.
create or replace function public.email_settings_guard()
returns trigger
language plpgsql
as $$
begin
  if current_user = 'authenticated'
    and (tg_op = 'INSERT' and (new.suspended_at is not null or new.suspended_reason is not null)
      or tg_op = 'UPDATE' and (new.suspended_at is distinct from old.suspended_at or new.suspended_reason is distinct from old.suspended_reason)) then
    raise exception 'Solo il sistema può cambiare la sospensione degli invii';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger email_settings_guard before insert or update on public.email_settings
  for each row execute function public.email_settings_guard();
