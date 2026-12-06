-- Attività del team (plan tappa 10, Task 5): rights of the worker (automation step, notices of the due day),
-- updated_at, done_at that follows the status, and the limit for who can only view: on a task assigned to them they
-- change the status (and the place in the board), nothing else.
grant select, insert, update on public.tasks to crm_mail;
--> statement-breakpoint
create trigger tasks_set_updated_at before update on public.tasks for each row execute function public.set_updated_at();
--> statement-breakpoint
create or replace function public.task_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and current_user = 'authenticated'
    and not (new.account_id = any (select public.permitted_account_ids('tasks', 'edit'))) then
    if (new.title, new.description, new.assigned_user_id, new.due_on, new.due_time, new.priority, new.contact_id, new.company_id,
        new.deal_id, new.campaign_id, new.automation_id, new.created_by, new.account_id)
      is distinct from
       (old.title, old.description, old.assigned_user_id, old.due_on, old.due_time, old.priority, old.contact_id, old.company_id,
        old.deal_id, old.campaign_id, old.automation_id, old.created_by, old.account_id) then
      raise exception 'Con il tuo ruolo puoi solo cambiare lo stato delle attività assegnate a te';
    end if;
  end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new.done_at := case when new.status = 'done' then now() else null end;
  end if;
  if tg_op = 'UPDATE' and new.due_on is distinct from old.due_on then
    new.due_notified_on := null;
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger task_guard before insert or update on public.tasks for each row execute function public.task_guard();
--> statement-breakpoint
create trigger tasks_support_write after insert or update or delete on public.tasks for each row execute function public.log_support_write();
