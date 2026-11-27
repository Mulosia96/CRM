-- Table privileges of the email worker (crm_mail) for the automations: RLS limits every row to one account.
grant select, update on public.automations to crm_mail;
--> statement-breakpoint
grant select on public.automation_emails to crm_mail;
--> statement-breakpoint
grant select, insert, update, delete on public.automation_enrollments, public.automation_step_runs to crm_mail;
--> statement-breakpoint
grant select, update, delete on public.automation_signals to crm_mail;
--> statement-breakpoint
grant select, insert, delete on public.notifications to crm_mail;
--> statement-breakpoint
-- Users read their notifications and only mark them as read; they never write the worker's tables.
revoke insert, update, delete on public.automation_enrollments, public.automation_step_runs, public.automation_signals,
  public.automation_runs_state from authenticated, anon;
--> statement-breakpoint
revoke select on public.automation_signals, public.automation_runs_state from authenticated, anon;
--> statement-breakpoint
revoke insert, delete on public.notifications from authenticated, anon;
--> statement-breakpoint
revoke update on public.notifications from authenticated, anon;
--> statement-breakpoint
grant update (read_at) on public.notifications to authenticated;
--> statement-breakpoint
-- An automation is born a draft; switching it on, pausing or switching it off needs the permission to send
-- (design 2026-11-02 §4.2). Column-level RLS does not exist, hence the trigger (same as campaigns_guard).
create or replace function public.automations_guard()
returns trigger
language plpgsql
as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' and new.status <> 'draft' then
      raise exception 'Un''automazione nasce come bozza';
    end if;
    if tg_op = 'UPDATE' and (new.status is distinct from old.status
        or new.activated_at is distinct from old.activated_at or new.activated_by is distinct from old.activated_by)
      and new.account_id not in (select public.permitted_account_ids('automations', 'send')) then
      raise exception 'Serve il permesso di accendere le automazioni';
    end if;
    if tg_op = 'DELETE' and old.status in ('active', 'paused') then
      raise exception 'Si cancella solo un''automazione spenta o in bozza';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
--> statement-breakpoint
create trigger automations_guard before insert or update or delete on public.automations
  for each row execute function public.automations_guard();
