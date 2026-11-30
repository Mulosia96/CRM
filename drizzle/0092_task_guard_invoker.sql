-- task_guard must see the role of the person (current_user = authenticated), so it runs as the caller. The check of
-- the permission is nested: the worker (crm_mail) may not call permitted_account_ids.
create or replace function public.task_guard()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and current_user = 'authenticated' then
    if not (new.account_id = any (array(select public.permitted_account_ids('tasks', 'edit')))) then
      if (new.title, new.description, new.assigned_user_id, new.due_on, new.due_time, new.priority, new.contact_id, new.company_id,
          new.deal_id, new.campaign_id, new.automation_id, new.created_by, new.account_id)
        is distinct from
         (old.title, old.description, old.assigned_user_id, old.due_on, old.due_time, old.priority, old.contact_id, old.company_id,
          old.deal_id, old.campaign_id, old.automation_id, old.created_by, old.account_id) then
        raise exception 'Con il tuo ruolo puoi solo cambiare lo stato delle attività assegnate a te';
      end if;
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
