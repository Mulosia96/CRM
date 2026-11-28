-- The "first order" check looks at the other orders of the person only when an automation switched on listens for
-- it: a large import of orders (or an account without automations) does not pay for it on every row.
create or replace function public.automation_signal_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'completed' and new.contact_id is not null and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    perform automation_signal(new.account_id, 'order_completed', new.contact_id, jsonb_build_object('orderId', new.id));
    if exists (select 1 from automations a where a.account_id = new.account_id and a.status = 'active' and a.trigger->>'type' = 'first_order')
      and not exists (
        select 1 from orders o where o.account_id = new.account_id and o.contact_id = new.contact_id and o.status = 'completed' and o.id <> new.id
      ) then
      perform automation_signal(new.account_id, 'first_order', new.contact_id, jsonb_build_object('orderId', new.id));
    end if;
  end if;
  return null;
end
$$;
