ALTER TABLE "list_subscriptions" DROP CONSTRAINT "list_subscriptions_source_check";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "join_list_id" uuid;--> statement-breakpoint
ALTER TABLE "list_subscriptions" ADD CONSTRAINT "list_subscriptions_source_check" CHECK ("list_subscriptions"."source" in ('manual','import','form','segment','automation','event'));--> statement-breakpoint
-- Tutto collegato (plan tappa 10, Task 7). The list of an event: when the list is deleted the event keeps going.
ALTER TABLE "events" ADD CONSTRAINT "events_join_list_id_fk" FOREIGN KEY ("join_list_id") REFERENCES "public"."mailing_lists"("id") ON DELETE set null;
--> statement-breakpoint
-- The automations that use some lists, segments or tags (in the trigger, the steps, the branches or the audience),
-- also for who cannot see automations: before a delete the CRM says where a thing is used. The name is given
-- only to who can see automations; the others get only the status.
create or replace function public.automations_using(p_account uuid, p_ids uuid[])
returns table (used_id uuid, automation_id uuid, name text, status text)
language sql
stable
security definer
set search_path = public
as $$
  select u.id, a.id,
    case when p_account = any (select public.permitted_account_ids('automations', 'view')) then a.name end,
    a.status
  from automations a
  cross join unnest(p_ids) as u(id)
  where p_account = any (select public.member_account_ids())
    and a.account_id = p_account
    and position(u.id::text in a.trigger::text || a.steps::text || coalesce(a.schedule::text, '')) > 0
  order by a.name
$$;
--> statement-breakpoint
revoke execute on function public.automations_using(uuid, uuid[]) from public, anon;
--> statement-breakpoint
grant execute on function public.automations_using(uuid, uuid[]) to authenticated;
