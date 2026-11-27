-- Issues of a newsletter are campaigns with automation_id (design 2026-11-02 §6.6). Approving them, or moving their
-- state, needs automations.send (not campaigns.send); taking the approval away by changing a draft or an approved
-- issue is allowed to who can edit it, and brings it back to draft. Ordinary campaigns keep the rules of 0041.
create or replace function public.campaigns_guard()
returns trigger
language plpgsql
as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' and (new.status <> 'draft' or new.automation_id is not null or new.approved_by is not null or new.approved_at is not null) then
      raise exception 'Una campagna nasce come bozza';
    end if;
    if tg_op = 'UPDATE' then
      if new.automation_id is distinct from old.automation_id or new.scheduled_at is distinct from old.scheduled_at and old.automation_id is not null then
        raise exception 'L''uscita di una newsletter resta legata alla sua data';
      end if;
      if old.automation_id is not null then
        if (new.status is distinct from old.status or new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at)
          and not (new.status = 'draft' and old.status in ('draft', 'scheduled') and new.approved_by is null and new.approved_at is null)
          and new.account_id not in (select public.permitted_account_ids('automations', 'send')) then
          raise exception 'Serve il permesso di approvare le uscite della newsletter';
        end if;
        if new.status <> 'draft' and (new.subject is distinct from old.subject or new.preheader is distinct from old.preheader
          or new.blocks is distinct from old.blocks or new.audience is distinct from old.audience) then
          raise exception 'Si cambia solo una bozza';
        end if;
      else
        if new.status is distinct from old.status
          and new.account_id not in (select public.permitted_account_ids('campaigns', 'send')) then
          raise exception 'Serve il permesso di inviare le campagne';
        end if;
        if old.status <> 'draft' and (new.subject is distinct from old.subject or new.preheader is distinct from old.preheader
          or new.blocks is distinct from old.blocks or new.audience is distinct from old.audience) then
          raise exception 'Si cambia solo una bozza';
        end if;
      end if;
    end if;
  end if;
  return new;
end
$$;
--> statement-breakpoint
-- The worker creates the issues (policy in 0050).
grant insert on public.campaigns to crm_mail;
