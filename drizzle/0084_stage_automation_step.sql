-- Step "Cambia fase" of the automations (plan tappa 10, Task 3). The worker runs as crm_mail, which does not write
-- people: this function moves the stage of one person of the account of the current mail work, forward or back
-- (the business chose it), and the trigger stage_history writes the history with the reason "automation".
create or replace function public.stage_from_automation(p_account uuid, p_contact uuid, p_stage text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  previous text := current_setting('crm.stage_reason', true);
  changed int;
begin
  if p_account is distinct from mail_account_id() then
    raise exception 'stage_from_automation: account not of the current mail work';
  end if;
  perform set_config('crm.stage_reason', 'automation', true);
  update contacts set stage = p_stage
  where id = p_contact and account_id = p_account and deleted_at is null and stage is distinct from p_stage;
  get diagnostics changed = row_count;
  perform set_config('crm.stage_reason', coalesce(previous, ''), true);
  return changed > 0;
end
$$;
--> statement-breakpoint
revoke execute on function public.stage_from_automation(uuid, uuid, text) from public, anon, authenticated;
--> statement-breakpoint
grant execute on function public.stage_from_automation(uuid, uuid, text) to crm_mail;
