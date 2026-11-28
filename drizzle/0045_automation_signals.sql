-- Signals for the automations (tappa 5): what happens in the database, from any path (CRM, site API, import,
-- bulk operations, cash desk), is written in automation_signals for the worker. A signal is written only when the
-- account has an active automation that starts from it, so accounts without automations write nothing.
create or replace function public.automation_signal(p_account uuid, p_kind text, p_contact uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  starts text[];
begin
  if p_contact is null then
    return;
  end if;
  starts := case p_kind
    when 'tag_added' then array['tag_added']
    when 'list_joined' then array['list_joined', 'audience']
    when 'order_completed' then array['order_completed', 'level_up']
    when 'first_order' then array['first_order']
    when 'points_changed' then array['points_reached', 'reward_unlocked']
    when 'form_submitted' then array['form_submitted']
    when 'clicked_campaign' then array['clicked_campaign']
    else array[]::text[]
  end;
  if exists (select 1 from automations a where a.account_id = p_account and a.status = 'active' and a.trigger->>'type' = any (starts)) then
    insert into automation_signals (account_id, kind, contact_id, data) values (p_account, p_kind, p_contact, coalesce(p_data, '{}'::jsonb));
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function public.automation_signal(uuid, text, uuid, jsonb) from public, anon, authenticated;
--> statement-breakpoint
create or replace function public.automation_signal_tag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.entity_type = 'contact' then
    perform automation_signal(new.account_id, 'tag_added', new.entity_id, jsonb_build_object('tagId', new.tag_id));
  end if;
  return null;
end
$$;
--> statement-breakpoint
create trigger automation_signal_tag after insert on public.entity_tags
  for each row execute function public.automation_signal_tag();
--> statement-breakpoint
create or replace function public.automation_signal_list()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'subscribed' and (tg_op = 'INSERT' or old.status is distinct from 'subscribed') then
    perform automation_signal(new.account_id, 'list_joined', new.contact_id, jsonb_build_object('listId', new.list_id));
  end if;
  return null;
end
$$;
--> statement-breakpoint
create trigger automation_signal_list after insert or update of status on public.list_subscriptions
  for each row execute function public.automation_signal_list();
--> statement-breakpoint
create or replace function public.automation_signal_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'completed' and new.contact_id is not null and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    perform automation_signal(new.account_id, 'order_completed', new.contact_id, jsonb_build_object('orderId', new.id));
    if not exists (
      select 1 from orders o where o.account_id = new.account_id and o.contact_id = new.contact_id and o.status = 'completed' and o.id <> new.id
    ) then
      perform automation_signal(new.account_id, 'first_order', new.contact_id, jsonb_build_object('orderId', new.id));
    end if;
  end if;
  return null;
end
$$;
--> statement-breakpoint
create trigger automation_signal_order after insert or update of status on public.orders
  for each row execute function public.automation_signal_order();
--> statement-breakpoint
create or replace function public.automation_signal_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.delta > 0 then
    perform automation_signal(new.account_id, 'points_changed', new.contact_id, jsonb_build_object('delta', new.delta, 'kind', new.kind, 'ledgerId', new.id));
  end if;
  return null;
end
$$;
--> statement-breakpoint
create trigger automation_signal_points after insert on public.loyalty_ledger
  for each row execute function public.automation_signal_points();
--> statement-breakpoint
create or replace function public.automation_signal_form()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind = 'form' and new.entity_type = 'contact' then
    perform automation_signal(new.account_id, 'form_submitted', new.entity_id, jsonb_build_object('formId', new.data->>'formId'));
  end if;
  return null;
end
$$;
--> statement-breakpoint
create trigger automation_signal_form after insert on public.timeline_events
  for each row execute function public.automation_signal_form();
--> statement-breakpoint
create or replace function public.automation_signal_click()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind = 'campaign' and new.first_click_at is not null and old.first_click_at is null then
    perform automation_signal(new.account_id, 'clicked_campaign', new.contact_id, jsonb_build_object('campaignId', new.campaign_id));
  end if;
  return null;
end
$$;
--> statement-breakpoint
create trigger automation_signal_click after update of first_click_at on public.email_messages
  for each row execute function public.automation_signal_click();
