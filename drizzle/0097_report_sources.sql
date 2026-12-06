-- Report a 360° (plan tappa 12, Task 1). The history of the stages of people for the reports, and an index for
-- the sources that read the timeline (stages and form submissions) of a whole account.
create index if not exists "timeline_events_report_idx" on "timeline_events" using btree ("account_id", "kind", "occurred_at") where kind in ('stage', 'form');
--> statement-breakpoint
-- Every move of stage of the people of an account, one row each, with the days spent in the stage before.
-- The history is written since 2026-11-30 (migration 0083). Before it (choice 2B) the moves are estimated as
-- 0083 decided the stages: Lead when the person was created, Opportunità at the first deal (if before the first
-- order), Cliente at the first completed order, Cliente fedele at the third. Estimated moves say so.
-- Security invoker: the rights of who asks (contacts, timeline, orders, deals) apply.
create or replace function public.stage_moves(p_account uuid)
returns table (contact_id uuid, moved_at timestamptz, from_stage text, to_stage text, estimated boolean, days_before double precision)
language sql
stable
security invoker
set search_path = public
as $$
  with logged as (
    select te.entity_id as contact_id, te.occurred_at as moved_at, te.data ->> 'from' as from_stage, te.data ->> 'to' as to_stage
    from timeline_events te
    where te.account_id = p_account and te.kind = 'stage' and te.entity_type = 'contact'
  ),
  firsts as (
    select l.contact_id, min(l.moved_at) as at, (array_agg(l.from_stage order by l.moved_at))[1] as first_from
    from logged l
    group by l.contact_id
  ),
  people as (
    select c.id, c.created_at, c.stage, f.first_from,
      least(coalesce(f.at, 'infinity'::timestamptz), '2026-11-30 00:00:00+01'::timestamptz) as cutoff
    from contacts c
    left join firsts f on f.contact_id = c.id
    where c.account_id = p_account and c.deleted_at is null
  ),
  bought as (
    select o.contact_id, min(o.ordered_at) as first_at, (array_agg(o.ordered_at order by o.ordered_at))[3] as third_at
    from orders o
    where o.account_id = p_account and o.status = 'completed' and o.contact_id is not null
    group by o.contact_id
  ),
  dealt as (
    select d.contact_id, min(d.created_at) as at
    from deals d
    where d.account_id = p_account and d.deleted_at is null and d.contact_id is not null
    group by d.contact_id
  ),
  guessed as (
    select p.id as contact_id, greatest(g.at, p.created_at) as moved_at, g.stage as to_stage, g.n
    from people p
    left join bought b on b.contact_id = p.id
    left join dealt d on d.contact_id = p.id
    cross join lateral (
      values
        (case when d.at < coalesce(b.first_at, 'infinity'::timestamptz) then d.at end, 'opportunity', 1),
        (b.first_at, 'customer', 2),
        (b.third_at, 'loyal', 3)
    ) as g (at, stage, n)
    where g.at is not null and g.at < p.cutoff
      -- A stage the history already has (an old order imported later) is not counted twice.
      and not exists (select 1 from logged l where l.contact_id = p.id and l.to_stage = g.stage)
  ),
  entries as (
    select p.id as contact_id, p.created_at as moved_at,
      case when exists (select 1 from guessed g where g.contact_id = p.id) then 'lead' else coalesce(p.first_from, p.stage) end as to_stage,
      p.created_at < '2026-11-30 00:00:00+01'::timestamptz as estimated
    from people p
  ),
  early as (
    select x.contact_id, x.moved_at, lag(x.to_stage) over (partition by x.contact_id order by x.moved_at, x.n) as from_stage, x.to_stage, x.n
    from (
      select e.contact_id, e.moved_at, e.to_stage, 0 as n from entries e
      union all
      select g.contact_id, g.moved_at, g.to_stage, g.n from guessed g
    ) x
  ),
  moves as (
    select e.contact_id, e.moved_at, null::text as from_stage, e.to_stage, e.estimated from entries e
    union all
    select y.contact_id, y.moved_at, y.from_stage, y.to_stage, true from early y where y.n > 0
    union all
    select l.contact_id, l.moved_at, l.from_stage, l.to_stage, false from logged l join people p on p.id = l.contact_id
  )
  select m.contact_id, m.moved_at, m.from_stage, m.to_stage, m.estimated,
    extract(epoch from (m.moved_at - lag(m.moved_at) over (partition by m.contact_id order by m.moved_at, m.from_stage nulls first))) / 86400.0
  from moves m
$$;
--> statement-breakpoint
revoke execute on function public.stage_moves(uuid) from public, anon;
--> statement-breakpoint
grant execute on function public.stage_moves(uuid) to authenticated;
