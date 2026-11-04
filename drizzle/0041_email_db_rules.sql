-- Rules of the emails that hold in the database too (final review of tappa 4, I4): a signed-in user could
-- otherwise reach these tables directly with their token. The services check the same rules first.

-- Suspension and ramp-up belong to the system: a user can neither delete the settings nor move the first send.
create or replace function public.email_settings_guard()
returns trigger
language plpgsql
as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'DELETE' then
      raise exception 'Le impostazioni delle email non si eliminano';
    end if;
    if tg_op = 'INSERT' and (new.suspended_at is not null or new.suspended_reason is not null or new.first_send_at is not null)
      or tg_op = 'UPDATE' and (new.suspended_at is distinct from old.suspended_at or new.suspended_reason is distinct from old.suspended_reason
        or new.first_send_at is distinct from old.first_send_at) then
      raise exception 'Solo il sistema può cambiare la sospensione e la rampa degli invii';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
--> statement-breakpoint
drop trigger if exists email_settings_guard on public.email_settings;
--> statement-breakpoint
create trigger email_settings_guard before insert or update or delete on public.email_settings
  for each row execute function public.email_settings_guard();
--> statement-breakpoint
-- A campaign is born a draft; it changes state only with the permission to send, and its content and audience
-- change only while it is a draft. The worker (crm_mail) moves it through "sending" and "sent".
create or replace function public.campaigns_guard()
returns trigger
language plpgsql
as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' and new.status <> 'draft' then
      raise exception 'Una campagna nasce come bozza';
    end if;
    if tg_op = 'UPDATE' then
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
  return new;
end
$$;
--> statement-breakpoint
create trigger campaigns_guard before insert or update on public.campaigns
  for each row execute function public.campaigns_guard();
--> statement-breakpoint
-- Who left a list comes back only through the site form and its confirmation (crm_site, crm_mail).
create or replace function public.list_subscriptions_guard()
returns trigger
language plpgsql
as $$
begin
  if current_user = 'authenticated' and old.status = 'unsubscribed' and new.status <> 'unsubscribed' then
    raise exception 'Chi si è disiscritto torna solo con il modulo e la conferma';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger list_subscriptions_guard before update on public.list_subscriptions
  for each row execute function public.list_subscriptions_guard();
--> statement-breakpoint
-- For the insert policy of email_messages: the address of the signed-in user, and how many emails of a kind
-- they queued recently. Security definer because a role without campaigns.view cannot read email_messages.
create or replace function public.my_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$ select lower(email) from auth.users where id = auth.uid() $$;
--> statement-breakpoint
create or replace function public.my_recent_emails(p_kind text, p_since interval)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from public.email_messages
  where created_by = auth.uid() and kind = p_kind and queued_at > now() - p_since
$$;
--> statement-breakpoint
revoke all on function public.my_email() from public;
--> statement-breakpoint
revoke all on function public.my_recent_emails(text, interval) from public;
--> statement-breakpoint
grant execute on function public.my_email() to authenticated;
--> statement-breakpoint
grant execute on function public.my_recent_emails(text, interval) to authenticated;
