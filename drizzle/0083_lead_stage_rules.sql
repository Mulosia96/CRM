-- Fasi del lead (plan tappa 10, Task 3). Every change of stage, from any path (CRM, site API, import, bulk
-- operations, automations, cash desk), is written in the history and becomes a signal for the automations.
-- The automatic moves go only forward and never touch "other"; the business switches each one off in
-- accounts.stage_rules (missing = on, choice 3B).
create or replace function public.stage_rank(p_stage text)
returns int
language sql
immutable
as $$
  select case p_stage
    when 'subscriber' then 0 when 'lead' then 1 when 'mql' then 2 when 'sql' then 3
    when 'opportunity' then 4 when 'customer' then 5 when 'loyal' then 6 else -1 end
$$;
--> statement-breakpoint
-- The stage of what is already in the CRM: Cliente fedele with three completed orders, Cliente with one,
-- Opportunità with an open deal, Lead the others (the default). Written without history: it is the starting point.
update contacts c set stage = case
    when (select count(*) from orders o where o.account_id = c.account_id and o.contact_id = c.id and o.status = 'completed') >= 3 then 'loyal'
    when exists (select 1 from orders o where o.account_id = c.account_id and o.contact_id = c.id and o.status = 'completed') then 'customer'
    when exists (
      select 1 from deals d join sales_stages s on s.id = d.stage_id
      where d.account_id = c.account_id and d.contact_id = c.id and s.kind = 'open'
    ) then 'opportunity'
    else 'lead' end;
--> statement-breakpoint
update companies c set stage = case
    when (select count(*) from orders o where o.account_id = c.account_id and o.company_id = c.id and o.status = 'completed') >= 3 then 'loyal'
    when exists (select 1 from orders o where o.account_id = c.account_id and o.company_id = c.id and o.status = 'completed') then 'customer'
    when exists (
      select 1 from deals d join sales_stages s on s.id = d.stage_id
      where d.account_id = c.account_id and d.company_id = c.id and s.kind = 'open'
    ) then 'opportunity'
    else 'lead' end;
--> statement-breakpoint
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
    when 'stage_changed' then array['stage_changed']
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
-- History of a change: date of the change, a timeline event (who, from, to, why) and the signal for the automations.
-- The reason comes from the transaction setting crm.stage_reason (set by advance_stage); a person's change is "manual".
create or replace function public.stage_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  reason text := coalesce(nullif(current_setting('crm.stage_reason', true), ''), 'manual');
begin
  if new.stage is distinct from old.stage then
    new.stage_changed_at := now();
    insert into timeline_events (account_id, entity_type, entity_id, kind, actor_user_id, data)
    values (
      new.account_id,
      case tg_table_name when 'contacts' then 'contact' else 'company' end,
      new.id,
      'stage',
      case when reason = 'manual' then auth.uid() else null end,
      jsonb_build_object('from', old.stage, 'to', new.stage, 'reason', reason)
    );
    if tg_table_name = 'contacts' then
      perform automation_signal(new.account_id, 'stage_changed', new.id, jsonb_build_object('from', old.stage, 'to', new.stage));
    end if;
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger stage_history before update of stage on public.contacts
  for each row execute function public.stage_history();
--> statement-breakpoint
create trigger stage_history before update of stage on public.companies
  for each row execute function public.stage_history();
--> statement-breakpoint
-- One automatic move: only when the rule is on, only forward, never from "other".
create or replace function public.advance_stage(p_account uuid, p_table text, p_id uuid, p_to text, p_rule text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  previous text := current_setting('crm.stage_reason', true);
begin
  if p_id is null then
    return;
  end if;
  if coalesce((select (a.stage_rules->>p_rule)::boolean from accounts a where a.id = p_account), true) = false then
    return;
  end if;
  perform set_config('crm.stage_reason', p_rule, true);
  if p_table = 'contacts' then
    update contacts set stage = p_to
    where id = p_id and account_id = p_account and stage <> 'other' and stage_rank(stage) < stage_rank(p_to);
  else
    update companies set stage = p_to
    where id = p_id and account_id = p_account and stage <> 'other' and stage_rank(stage) < stage_rank(p_to);
  end if;
  perform set_config('crm.stage_reason', coalesce(previous, ''), true);
end
$$;
--> statement-breakpoint
revoke execute on function public.advance_stage(uuid, text, uuid, text, text) from public, anon, authenticated;
--> statement-breakpoint
-- Completed order: first one → Cliente, third one → Cliente fedele.
create or replace function public.stage_from_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  done int;
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    if new.contact_id is not null then
      select count(*) into done from orders o
      where o.account_id = new.account_id and o.contact_id = new.contact_id and o.status = 'completed';
      perform advance_stage(new.account_id, 'contacts', new.contact_id, 'customer', 'order');
      if done >= 3 then
        perform advance_stage(new.account_id, 'contacts', new.contact_id, 'loyal', 'loyal');
      end if;
    end if;
    if new.company_id is not null then
      select count(*) into done from orders o
      where o.account_id = new.account_id and o.company_id = new.company_id and o.status = 'completed';
      perform advance_stage(new.account_id, 'companies', new.company_id, 'customer', 'order');
      if done >= 3 then
        perform advance_stage(new.account_id, 'companies', new.company_id, 'loyal', 'loyal');
      end if;
    end if;
  end if;
  return null;
end
$$;
--> statement-breakpoint
create trigger stage_from_order after insert or update of status on public.orders
  for each row execute function public.stage_from_order();
--> statement-breakpoint
-- A deal with a person or a company → Opportunità.
create or replace function public.stage_from_deal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.contact_id is distinct from old.contact_id then
    perform advance_stage(new.account_id, 'contacts', new.contact_id, 'opportunity', 'deal');
  end if;
  if tg_op = 'INSERT' or new.company_id is distinct from old.company_id then
    perform advance_stage(new.account_id, 'companies', new.company_id, 'opportunity', 'deal');
  end if;
  return null;
end
$$;
--> statement-breakpoint
create trigger stage_from_deal after insert or update of contact_id, company_id on public.deals
  for each row execute function public.stage_from_deal();
--> statement-breakpoint
-- A form of the site (not a newsletter signup, which waits for the confirmation) → Lead.
create or replace function public.stage_from_form()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind = 'form' and new.entity_type = 'contact' and coalesce((new.data->>'list')::boolean, false) = false then
    perform advance_stage(new.account_id, 'contacts', new.entity_id, 'lead', 'form');
  end if;
  return null;
end
$$;
--> statement-breakpoint
create trigger stage_from_form after insert on public.timeline_events
  for each row execute function public.stage_from_form();
