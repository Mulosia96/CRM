-- Plans, free trial and read-only accounts (plan tappa 8, Task 1).

insert into public.plans (key, name, monthly_cents, yearly_cents, limits) values
  ('base', 'Base', 1900, 19000, '{"users": 3, "contacts": 5000, "emailsMonth": 2000, "automations": false}'),
  ('pro', 'Pro', 3900, 39000, '{"users": 10, "contacts": 25000, "emailsMonth": 10000, "automations": true}')
on conflict (key) do nothing;
--> statement-breakpoint

-- Accounts that existed before the subscriptions (Scrok and the demos) stay Pro for free.
insert into public.subscriptions (account_id, plan_key, status, free_until)
select a.id, 'pro', 'active', '2099-12-31T00:00:00Z' from public.accounts a
on conflict (account_id) do nothing;
--> statement-breakpoint

-- A new account starts with the 14-day trial of Pro: it ends when the 14th whole day after today ends, in Rome.
create or replace function public.start_trial()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.subscriptions (account_id, plan_key, status, trial_ends_at)
  values (new.id, 'pro', 'trialing', (((now() at time zone 'Europe/Rome')::date + 15)::timestamp) at time zone 'Europe/Rome')
  on conflict (account_id) do nothing;
  return new;
end;
$$;
--> statement-breakpoint
create trigger accounts_start_trial after insert on public.accounts for each row execute function public.start_trial();
--> statement-breakpoint

-- "The account may change its data": free months, a paid plan (also while Stripe retries a payment) or a running trial.
-- An account without a subscription row is writable (it cannot happen after this migration, but never lock by mistake).
create or replace function public.account_writable(account uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.status <> 'suspended' and (
        coalesce(s.free_until > now(), false)
        or s.status in ('active', 'past_due')
        or (s.status = 'trialing' and coalesce(s.trial_ends_at > now(), false))
      )
     from public.subscriptions s where s.account_id = account),
    true)
$$;
--> statement-breakpoint
revoke execute on function public.account_writable(uuid) from public, anon;
--> statement-breakpoint
grant execute on function public.account_writable(uuid) to authenticated, crm_site, crm_mail;
--> statement-breakpoint

-- Accounts where the current user may do `action` on `area`: owners everywhere, the others by role.
-- An account in read-only gives only "view" and "export", to everybody (plan tappa 8: read-only decided in the database).
create or replace function public.permitted_account_ids(area text, action text)
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
    select m.account_id from public.memberships m join public.roles r on r.id = m.role_id
    where m.user_id = auth.uid()
      and (r.preset = 'titolare' or coalesce(r.permissions -> area, '[]'::jsonb) ? action)
      and (action in ('view', 'export') or public.account_writable(m.account_id));
end;
$$;
