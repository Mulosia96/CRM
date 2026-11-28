-- Who goes to the trash goes out of the automations (design §6.5), whatever path put them there: one contact,
-- many at once, a merge. Restoring does not make them enter again. The trigger writes as its owner: the role
-- that trashes a contact may not write the entries of the automations.
create or replace function public.contacts_trash_exits_automations()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    update public.automation_enrollments
      set status = 'exited', exit_reason = 'Nel cestino', finished_at = now(), claimed_at = null, next_step_id = null
      where contact_id = new.id and account_id = new.account_id and status = 'active';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke all on function public.contacts_trash_exits_automations() from public;
--> statement-breakpoint
create trigger contacts_trash_exits_automations after update of deleted_at on public.contacts
  for each row execute function public.contacts_trash_exits_automations();
