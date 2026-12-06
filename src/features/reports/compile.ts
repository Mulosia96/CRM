import { sql, type SQL } from 'drizzle-orm'
import { OUTCOME_FILTER } from '@/features/campaigns/outcomes'
import { DEFAULT_PROGRAM, LEVEL_ORDER, type LoyaltyProgram } from '@/features/loyalty/rules'
import type { SourceKey } from './catalog'
import type { PeriodPreset, ReportSpec, Split } from './spec'

// From a checked ReportSpec to one aggregated query (plan tappa 6, Task 3). Field keys map to SQL here and are never
// spliced into it; values (accounts, thresholds, dates) are parameters. Dates are compared in Rome time.

export type CompileOpts = {
  accountId: string
  now: Date
  loyalty?: LoyaltyProgram
  /** WHERE on the people (FROM contacts) or companies (FROM companies) of the report, from a filter or a segment. */
  entityFilter?: SQL
  /** The modules on: a source made of more parts leaves out the ones off. */
  modules?: Partial<Record<'orders' | 'sales', boolean>>
  /** Only the people subscribed to this list. */
  listId?: string
  /** Period of the dashboard, instead of the one of the report. */
  period?: ReportSpec['period']
  /** Shift the period back by its own length (the comparison of the single number). */
  previous?: boolean
  limit: number
}

type Source = {
  from: SQL
  where: SQL
  /** The person (or company) of the row. */
  entity: SQL
  /** Rome-local timestamp the period applies to. */
  date: SQL
  fields: Record<string, SQL>
  /** Extra joins a field needs (only when that field is used). */
  joins?: Record<string, SQL>
  ready: Record<string, SQL>
}

const ROME = sql.raw(`'Europe/Rome'`)
const local = (col: SQL) => sql`(${col} at time zone ${ROME})`
const tidy = (col: SQL) => sql`nullif(initcap(lower(btrim(${col}))), '')`
const euro = (cents: SQL) => sql`(${cents}) / 100.0`

function customField(table: string, key: string, type: string): SQL {
  const raw = sql`(${sql.raw(table)}.custom ->> ${key})`
  switch (type) {
    case 'number':
      return sql`case when ${raw} ~ '^-?[0-9]+(\\.[0-9]+)?$' then ${raw}::numeric end`
    case 'date':
      return sql`case when ${raw} ~ '^\\d{4}-\\d{2}-\\d{2}$' then ${raw}::date::timestamp end`
    case 'bool':
      return sql`case when ${raw} in ('true','false') then ${raw} end`
    default:
      return sql`nullif(btrim(${raw}), '')`
  }
}

/** Where the person of the row lives: joined once as `pc`, province and region from public.italy_provinces (by the normalized key, a hash join). */
const PERSON_JOIN = (accountId: string, contactId: SQL) => sql`
  left join contacts pc on pc.id = ${contactId} and pc.account_id = ${accountId}
  left join italy_province_keys ppk on ppk.key = italy_key(pc.address ->> 'province')
  left join italy_provinces pp on pp.code = ppk.code`

const personFields = (prefix: string, alias = 'pc', prov = 'pp'): Record<string, SQL> => ({
  [`${prefix}city`]: tidy(sql.raw(`${alias}.address ->> 'city'`)),
  [`${prefix}province`]: sql.raw(`${prov}.code`),
  [`${prefix}region`]: sql.raw(`${prov}.region`),
  [`${prefix}source`]: sql.raw(`${alias}.source`),
  [`${prefix}stage`]: sql.raw(`${alias}.stage`),
})

const tagJoin = (accountId: string, type: 'contact' | 'company', id: SQL) => sql`
  left join entity_tags et on et.account_id = ${accountId} and et.entity_type = ${type} and et.entity_id = ${id}
  left join tags tg on tg.id = et.tag_id`

function levelOf(accountId: string, p: LoyaltyProgram): SQL {
  const levels = (LEVEL_ORDER.slice(1) as (keyof LoyaltyProgram['levels'])[]).reverse()
  const whens = levels.map(k => sql`when count(*) >= ${p.levels[k].minOrders} or coalesce(sum(o.paid_cents), 0) >= ${p.levels[k].minSpentCents} then ${k}`)
  return sql`case when exists (select 1 from loyalty_cards lc where lc.account_id = ${accountId} and lc.contact_id = contacts.id)
    then (select case ${sql.join(whens, sql` `)} else 'nuovo' end from orders o
          where o.account_id = ${accountId} and o.contact_id = contacts.id and o.status = 'completed' and o.ordered_at >= now() - interval '12 months')
    else 'none' end`
}

function sourceSql(key: SourceKey, o: CompileOpts, defs: Record<string, string>): Source {
  const acc = o.accountId
  const custom = (table: string) => Object.fromEntries(Object.entries(defs).map(([k, t]) => [`custom.${k}`, customField(table, k, t)]))
  switch (key) {
    case 'contacts':
      return {
        from: sql`contacts left join italy_province_keys cpk on cpk.key = italy_key(contacts.address ->> 'province') left join italy_provinces cp on cp.code = cpk.code`,
        where: sql`contacts.account_id = ${acc} and contacts.deleted_at is null`,
        entity: sql`contacts.id`,
        date: local(sql`contacts.created_at`),
        fields: {
          created_at: local(sql`contacts.created_at`),
          ...personFields('', 'contacts', 'cp'),
          tag: sql`tg.name`,
          consent_email: sql`coalesce((select c.status from consents c where c.account_id = ${acc} and c.contact_id = contacts.id and c.purpose = 'email_marketing' order by c.recorded_at desc limit 1), 'unknown')`,
          loyalty_level: levelOf(acc, o.loyalty ?? DEFAULT_PROGRAM),
          spent: euro(
            sql`(select coalesce(sum(o.total_cents), 0) from orders o where o.account_id = ${acc} and o.contact_id = contacts.id and o.status = 'completed')`,
          ),
          order_count: sql`(select count(*) from orders o where o.account_id = ${acc} and o.contact_id = contacts.id and o.status = 'completed')`,
          stage_days: sql`extract(epoch from (now() - sm.last_at)) / 86400.0`,
          ...custom('contacts'),
        },
        joins: {
          tag: tagJoin(acc, 'contact', sql`contacts.id`),
          // Since when the person is in its stage: the last move, logged or estimated (stage_moves, migration 0097).
          stage_days: sql`left join (select contact_id, max(moved_at) as last_at from public.stage_moves(${acc}) group by contact_id) sm on sm.contact_id = contacts.id`,
        },
        ready: {},
      }
    case 'companies':
      return {
        from: sql`companies left join italy_province_keys cpk on cpk.key = italy_key(companies.address ->> 'province') left join italy_provinces cp on cp.code = cpk.code`,
        where: sql`companies.account_id = ${acc} and companies.deleted_at is null`,
        entity: sql`companies.id`,
        date: local(sql`companies.created_at`),
        fields: {
          created_at: local(sql`companies.created_at`),
          name: sql`companies.name`,
          industry: tidy(sql`companies.industry`),
          stage: sql`companies.stage`,
          city: tidy(sql`companies.address ->> 'city'`),
          province: sql`cp.code`,
          region: sql`cp.region`,
          tag: sql`tg.name`,
          annual_revenue: euro(sql`companies.annual_revenue_cents`),
          people: sql`(select count(*) from contact_companies cc where cc.account_id = ${acc} and cc.company_id = companies.id)`,
          spent: euro(
            sql`(select coalesce(sum(o.total_cents), 0) from orders o where o.account_id = ${acc} and o.company_id = companies.id and o.status = 'completed')`,
          ),
          seo_score: sql`(select s.last_score from seo_sites s where s.account_id = ${acc} and s.company_id = companies.id and s.last_score is not null order by s.last_scanned_at desc limit 1)`,
          ...custom('companies'),
        },
        joins: { tag: tagJoin(acc, 'company', sql`companies.id`) },
        ready: {},
      }
    case 'orders':
      return {
        from: sql`orders ${PERSON_JOIN(acc, sql`orders.contact_id`)}`,
        where: sql`orders.account_id = ${acc} and orders.status = 'completed'`,
        entity: sql`orders.contact_id`,
        date: local(sql`orders.ordered_at`),
        fields: {
          ordered_at: local(sql`orders.ordered_at`),
          channel: sql`orders.channel`,
          total: euro(sql`orders.total_cents`),
          paid: euro(sql`orders.paid_cents`),
          points: sql`orders.points_expected`,
          ...personFields('person.'),
        },
        ready: {
          customers: sql`count(distinct orders.contact_id)`,
          avg_per_customer: sql`sum(orders.total_cents) / 100.0 / nullif(count(distinct orders.contact_id), 0)`,
          orders_per_customer: sql`count(*)::numeric / nullif(count(distinct orders.contact_id), 0)`,
        },
      }
    case 'order_lines':
      return {
        from: sql`order_lines join orders on orders.id = order_lines.order_id`,
        where: sql`order_lines.account_id = ${acc} and orders.account_id = ${acc} and orders.status = 'completed'`,
        entity: sql`orders.contact_id`,
        date: local(sql`orders.ordered_at`),
        fields: {
          product: tidy(sql`order_lines.name`),
          ordered_at: local(sql`orders.ordered_at`),
          channel: sql`orders.channel`,
          is_reward: sql`order_lines.is_reward::text`,
          quantity: sql`order_lines.quantity`,
          line_total: euro(sql`order_lines.quantity * order_lines.unit_price_cents`),
          unit_price: euro(sql`order_lines.unit_price_cents`),
        },
        ready: {},
      }
    case 'loyalty':
      return {
        from: sql`loyalty_ledger ${PERSON_JOIN(acc, sql`loyalty_ledger.contact_id`)} left join loyalty_rewards lr on lr.id = loyalty_ledger.reward_id`,
        where: sql`loyalty_ledger.account_id = ${acc}`,
        entity: sql`loyalty_ledger.contact_id`,
        date: local(sql`loyalty_ledger.created_at`),
        fields: {
          created_at: local(sql`loyalty_ledger.created_at`),
          kind: sql`loyalty_ledger.kind`,
          reward: sql`lr.name`,
          delta: sql`loyalty_ledger.delta`,
          ...personFields('person.'),
        },
        ready: {
          points_given: sql`coalesce(sum(loyalty_ledger.delta) filter (where loyalty_ledger.delta > 0), 0)`,
          points_used: sql`coalesce(-sum(loyalty_ledger.delta) filter (where loyalty_ledger.kind = 'redeem'), 0)`,
          members: sql`count(distinct loyalty_ledger.contact_id)`,
        },
      }
    case 'emails': {
      const n = (f: SQL) => sql`count(*) filter (where ${f})`
      const base = sql`case when ${n(OUTCOME_FILTER.delivered)} > 0 then ${n(OUTCOME_FILTER.delivered)} else ${n(OUTCOME_FILTER.sent)} end`
      return {
        from: sql`email_messages ${PERSON_JOIN(acc, sql`email_messages.contact_id`)}
          left join campaigns cm on cm.id = email_messages.campaign_id
          left join automations au on au.id = email_messages.automation_id`,
        where: sql`email_messages.account_id = ${acc} and email_messages.kind in ('campaign','automation')`,
        entity: sql`email_messages.contact_id`,
        date: local(sql`coalesce(email_messages.sent_at, email_messages.queued_at)`),
        fields: {
          sent_at: local(sql`coalesce(email_messages.sent_at, email_messages.queued_at)`),
          from: sql`case when email_messages.kind = 'automation' then au.name else cm.name end`,
          kind: sql`email_messages.kind`,
          campaign_kind: sql`cm.kind`,
          status: sql`email_messages.status`,
          weekday: sql`extract(isodow from ${local(sql`coalesce(email_messages.sent_at, email_messages.queued_at)`)})::int`,
          hour: sql`to_char(${local(sql`coalesce(email_messages.sent_at, email_messages.queued_at)`)}, 'HH24')`,
          clicks: sql`email_messages.clicks`,
          ...personFields('person.'),
        },
        ready: {
          sent: n(OUTCOME_FILTER.sent),
          delivered: n(OUTCOME_FILTER.delivered),
          opened: n(OUTCOME_FILTER.opened),
          clicked: n(OUTCOME_FILTER.clicked),
          unsubscribed: n(OUTCOME_FILTER.unsubscribed),
          complained: n(OUTCOME_FILTER.complained),
          open_rate: sql`100.0 * ${n(OUTCOME_FILTER.opened)} / nullif(${base}, 0)`,
          click_rate: sql`100.0 * ${n(OUTCOME_FILTER.clicked)} / nullif(${base}, 0)`,
          unsubscribe_rate: sql`100.0 * ${n(OUTCOME_FILTER.unsubscribed)} / nullif(${base}, 0)`,
          complaint_rate: sql`100.0 * ${n(OUTCOME_FILTER.complained)} / nullif(${base}, 0)`,
        },
      }
    }
    case 'automations':
      return {
        from: sql`automation_enrollments join automations au on au.id = automation_enrollments.automation_id`,
        where: sql`automation_enrollments.account_id = ${acc}`,
        entity: sql`automation_enrollments.contact_id`,
        date: local(sql`automation_enrollments.entered_at`),
        fields: {
          entered_at: local(sql`automation_enrollments.entered_at`),
          automation: sql`au.name`,
          status: sql`automation_enrollments.status`,
          exit_reason: sql`automation_enrollments.exit_reason`,
        },
        ready: {
          inside: sql`count(*) filter (where automation_enrollments.status = 'active')`,
          done: sql`count(*) filter (where automation_enrollments.status = 'done')`,
          exited: sql`count(*) filter (where automation_enrollments.status = 'exited')`,
        },
      }
    case 'deals': {
      // Closed = won or lost, with the date it happened; days to close from creation, for closed deals only.
      const closedAt = sql`coalesce(deals.won_at, deals.lost_at)`
      const won = sql`ds.kind = 'won'`
      const closed = sql`ds.kind in ('won','lost')`
      return {
        from: sql`deals join sales_stages ds on ds.id = deals.stage_id join sales_pipelines dp on dp.id = deals.pipeline_id
          ${PERSON_JOIN(acc, sql`deals.contact_id`)}
          left join companies dc on dc.id = deals.company_id and dc.account_id = ${acc}`,
        where: sql`deals.account_id = ${acc} and deals.deleted_at is null`,
        entity: sql`deals.contact_id`,
        date: local(sql`deals.created_at`),
        fields: {
          created_at: local(sql`deals.created_at`),
          expected_close_on: sql`deals.expected_close_on::timestamp`,
          closed_at: local(closedAt),
          pipeline: sql`dp.name`,
          stage: sql`ds.name`,
          outcome: sql`ds.kind`,
          owner: sql`public.member_email(deals.account_id, deals.owner_user_id)`,
          lost_reason: sql`deals.lost_reason`,
          value: euro(sql`deals.value_cents`),
          weighted: euro(sql`deals.value_cents * ds.probability / 100.0`),
          days_to_close: sql`case when ${closed} then extract(epoch from (${closedAt} - deals.created_at)) / 86400.0 end`,
          ...personFields('person.'),
          'company.industry': tidy(sql`dc.industry`),
          'company.revenue': euro(sql`dc.annual_revenue_cents`),
        },
        ready: {
          open_value: euro(sql`coalesce(sum(deals.value_cents) filter (where ds.kind = 'open'), 0)`),
          weighted_value: euro(sql`coalesce(sum(deals.value_cents * ds.probability / 100.0) filter (where ds.kind = 'open'), 0)`),
          won_value: euro(sql`coalesce(sum(deals.value_cents) filter (where ${won}), 0)`),
          win_rate: sql`100.0 * count(*) filter (where ${won}) / nullif(count(*) filter (where ${closed}), 0)`,
          avg_days_to_close: sql`avg(extract(epoch from (${closedAt} - deals.created_at)) / 86400.0) filter (where ${closed})`,
          open: sql`count(*) filter (where ds.kind = 'open')`,
          won: sql`count(*) filter (where ${won})`,
          lost: sql`count(*) filter (where ds.kind = 'lost')`,
        },
      }
    }
    case 'quotes': {
      const answered = sql`quotes.status in ('accepted','rejected')`
      return {
        from: sql`quotes ${PERSON_JOIN(acc, sql`quotes.contact_id`)}`,
        where: sql`quotes.account_id = ${acc} and quotes.deleted_at is null and quotes.number is not null`,
        entity: sql`quotes.contact_id`,
        date: local(sql`quotes.sent_at`),
        fields: {
          sent_at: local(sql`quotes.sent_at`),
          status: sql`quotes.status`,
          taxable: euro(sql`quotes.taxable_cents`),
          total: euro(sql`quotes.total_cents`),
          days_to_answer: sql`case when ${answered} then extract(epoch from (quotes.answered_at - quotes.sent_at)) / 86400.0 end`,
          ...personFields('person.'),
        },
        ready: {
          accepted: sql`count(*) filter (where quotes.status = 'accepted')`,
          acceptance_rate: sql`100.0 * count(*) filter (where quotes.status = 'accepted') / nullif(count(*) filter (where quotes.status not in ('cancelled','replaced')), 0)`,
          accepted_value: euro(sql`coalesce(sum(quotes.taxable_cents) filter (where quotes.status = 'accepted'), 0)`),
        },
      }
    }
    case 'quote_lines':
      return {
        from: sql`quote_lines join quotes on quotes.id = quote_lines.quote_id`,
        where: sql`quote_lines.account_id = ${acc} and quotes.account_id = ${acc} and quotes.deleted_at is null and quotes.number is not null`,
        entity: sql`quotes.contact_id`,
        date: local(sql`quotes.sent_at`),
        fields: {
          product: tidy(sql`quote_lines.name`),
          sent_at: local(sql`quotes.sent_at`),
          status: sql`quotes.status`,
          quantity: sql`quote_lines.quantity`,
          amount: euro(sql`round(quote_lines.quantity * quote_lines.unit_price_cents * (100 - quote_lines.discount_percent) / 100.0)`),
        },
        ready: {},
      }
    case 'contracts': {
      // Live = active (also when it waits for the renewal to be recorded); the annual value of a one-off contract is none.
      const today = sql`(now() at time zone ${ROME})::date`
      const annual = sql`case contracts.frequency when 'month' then contracts.value_cents * 12 when 'year' then contracts.value_cents end`
      const live = sql`contracts.status = 'active'`
      return {
        from: sql`contracts ${PERSON_JOIN(acc, sql`contracts.contact_id`)}`,
        where: sql`contracts.account_id = ${acc}`,
        entity: sql`contracts.contact_id`,
        date: sql`contracts.starts_on::timestamp`,
        fields: {
          starts_on: sql`contracts.starts_on::timestamp`,
          ends_on: sql`contracts.ends_on::timestamp`,
          signed_on: sql`contracts.signed_on::timestamp`,
          kind: sql`contracts.kind`,
          status: sql`contracts.status`,
          frequency: sql`contracts.frequency`,
          tacit: sql`contracts.tacit_renewal::text`,
          owner: sql`public.member_email(contracts.account_id, contracts.owner_user_id)`,
          cancel_reason: sql`contracts.cancel_reason`,
          value: euro(sql`contracts.value_cents`),
          annual_value: euro(annual),
          renewals: sql`contracts.renewals`,
          ...personFields('person.'),
        },
        ready: {
          active_annual_value: euro(sql`coalesce(sum(${annual}) filter (where ${live}), 0)`),
          active: sql`count(*) filter (where ${live})`,
          ending_90: sql`count(*) filter (where ${live} and contracts.ends_on between ${today} and ${today} + 90)`,
          cancelled: sql`count(*) filter (where contracts.status = 'cancelled')`,
          renewed: sql`coalesce(sum(contracts.renewals), 0)`,
        },
      }
    }
    case 'seo': {
      // Only finished analyses; "latest" marks the last one of each site, to count sites and not analyses.
      const latest = sql`seo_scans.id = (select x.id from seo_scans x where x.site_id = seo_scans.site_id and x.status = 'done' order by x.finished_at desc limit 1)`
      return {
        from: sql`seo_scans join seo_sites st on st.id = seo_scans.site_id left join companies sco on sco.id = st.company_id and sco.deleted_at is null`,
        where: sql`seo_scans.account_id = ${acc} and seo_scans.status = 'done'`,
        entity: sql`st.company_id`,
        date: local(sql`seo_scans.finished_at`),
        fields: {
          finished_at: local(sql`seo_scans.finished_at`),
          site: sql`st.host`,
          company: sql`sco.name`,
          trigger: sql`seo_scans.trigger`,
          latest: sql`(${latest})::text`,
          problem: sql`sp.id`,
          score: sql`seo_scans.score`,
          delta: sql`(seo_scans.comparison ->> 'delta')::int`,
          group_sicurezza: sql`(seo_scans.by_group ->> 'sicurezza')::int`,
          group_telefono: sql`(seo_scans.by_group ->> 'telefono')::int`,
          group_google: sql`(seo_scans.by_group ->> 'google')::int`,
          group_velocita: sql`(seo_scans.by_group ->> 'velocita')::int`,
          group_contatti: sql`(seo_scans.by_group ->> 'contatti')::int`,
        },
        joins: {
          problem: sql`left join lateral (select c ->> 'id' as id from jsonb_array_elements(seo_scans.checks) c where c ->> 'status' <> 'ok') sp on true`,
        },
        ready: {
          avg_score: sql`round(avg(seo_scans.score), 1)`,
          sites: sql`count(distinct seo_scans.site_id)`,
          worse: sql`count(distinct seo_scans.site_id) filter (where (seo_scans.comparison ->> 'delta')::int < 0)`,
          low: sql`count(distinct seo_scans.site_id) filter (where ${latest} and seo_scans.score < 50)`,
        },
      }
    }
    case 'events': {
      const signed = sql`event_people.status in ('registered','present')`
      return {
        from: sql`event_people join events ev on ev.id = event_people.event_id ${PERSON_JOIN(acc, sql`event_people.contact_id`)}`,
        where: sql`event_people.account_id = ${acc} and ev.account_id = ${acc}`,
        entity: sql`event_people.contact_id`,
        date: sql`ev.starts_on::timestamp`,
        fields: {
          event_on: sql`ev.starts_on::timestamp`,
          event: sql`ev.name`,
          type: sql`ev.type`,
          status: sql`event_people.status`,
          ...personFields('person.'),
        },
        ready: {
          registered: sql`count(*) filter (where ${signed})`,
          present: sql`count(*) filter (where event_people.status = 'present')`,
          presence_rate: sql`100.0 * count(*) filter (where event_people.status = 'present') / nullif(count(*) filter (where ${signed}), 0)`,
          new_people: sql`count(distinct event_people.contact_id) filter (where pc.source = 'event')`,
        },
      }
    }
    case 'tasks': {
      // Late: not done and past its day, or done after it (Rome days).
      const today = sql`(now() at time zone ${ROME})::date`
      const doneDay = sql`(tasks.done_at at time zone ${ROME})::date`
      const late = sql`(tasks.due_on is not null and ((tasks.status <> 'done' and tasks.due_on < ${today}) or (tasks.status = 'done' and ${doneDay} > tasks.due_on)))`
      return {
        from: sql`tasks`,
        where: sql`tasks.account_id = ${acc}`,
        entity: sql`tasks.contact_id`,
        date: local(sql`tasks.created_at`),
        fields: {
          created_at: local(sql`tasks.created_at`),
          due_on: sql`tasks.due_on::timestamp`,
          done_at: local(sql`tasks.done_at`),
          assignee: sql`coalesce(public.member_email(tasks.account_id, tasks.assigned_user_id), 'Nessuno')`,
          status: sql`tasks.status`,
          priority: sql`tasks.priority`,
          late: sql`${late}::text`,
          days_to_done: sql`case when tasks.status = 'done' then extract(epoch from (tasks.done_at - tasks.created_at)) / 86400.0 end`,
        },
        ready: {
          open: sql`count(*) filter (where tasks.status <> 'done')`,
          done: sql`count(*) filter (where tasks.status = 'done')`,
          late: sql`count(*) filter (where tasks.status <> 'done' and tasks.due_on < ${today})`,
          on_time_rate: sql`100.0 * count(*) filter (where tasks.status = 'done' and tasks.due_on is not null and ${doneDay} <= tasks.due_on) / nullif(count(*) filter (where tasks.status = 'done' and tasks.due_on is not null), 0)`,
          avg_days_to_done: sql`avg(extract(epoch from (tasks.done_at - tasks.created_at)) / 86400.0) filter (where tasks.status = 'done')`,
        },
      }
    }
    case 'stages':
      return {
        from: sql`public.stage_moves(${acc}) sm ${PERSON_JOIN(acc, sql`sm.contact_id`)}`,
        where: sql`true`,
        entity: sql`sm.contact_id`,
        date: local(sql`sm.moved_at`),
        fields: {
          moved_at: local(sql`sm.moved_at`),
          move: sql`coalesce(sm.from_stage, 'new') || '>' || sm.to_stage`,
          from: sql`coalesce(sm.from_stage, 'new')`,
          to: sql`sm.to_stage`,
          estimated: sql`sm.estimated::text`,
          days_before: sql`sm.days_before`,
          ...personFields('person.'),
        },
        ready: {
          people: sql`count(distinct sm.contact_id)`,
          new_customers: sql`count(distinct sm.contact_id) filter (where sm.to_stage = 'customer')`,
          customer_rate: sql`100.0 * count(distinct sm.contact_id) filter (where sm.to_stage = 'customer') / nullif(count(distinct sm.contact_id) filter (where sm.from_stage is null), 0)`,
          // The typical time (choice 3A): the median, that rare cases do not pull.
          typical_days: sql`percentile_cont(0.5) within group (order by sm.days_before) filter (where sm.from_stage is not null)`,
        },
      }
    case 'forms':
      return {
        from: sql`timeline_events fe ${PERSON_JOIN(acc, sql`fe.entity_id`)} left join forms fm on fm.id::text = fe.data ->> 'formId' and fm.account_id = ${acc}`,
        where: sql`fe.account_id = ${acc} and fe.kind = 'form' and fe.entity_type = 'contact'`,
        entity: sql`fe.entity_id`,
        date: local(sql`fe.occurred_at`),
        fields: {
          submitted_at: local(sql`fe.occurred_at`),
          form: sql`coalesce(fm.name, fe.data ->> 'formName')`,
          page: sql`fe.data ->> 'pageName'`,
          // New: the person was made by this submission (a few minutes before it at most).
          new_person: sql`(pc.created_at >= fe.occurred_at - interval '5 minutes')::text`,
          ...personFields('person.'),
        },
        ready: {
          people: sql`count(distinct fe.entity_id)`,
          new_people: sql`count(distinct fe.entity_id) filter (where pc.created_at >= fe.occurred_at - interval '5 minutes')`,
        },
      }
    case 'pages':
      // Visits are counted per page, day and source without people (choice 4A+B); the submissions are the form
      // events sent from a page, with their person, so a segment or a list leaves only the submissions.
      return {
        from: sql`(
          select lp.name as page, pv.day::timestamp as at, pv.source, pv.visits, pv.people, 0 as submissions, null::uuid as contact_id
          from page_visits pv join landing_pages lp on lp.id = pv.page_id and lp.account_id = ${acc}
          where pv.account_id = ${acc}
          union all
          select coalesce(lp.name, te.data ->> 'pageName'), ${local(sql`te.occurred_at`)}, coalesce(te.data ->> 'from', 'other'), 0, 0, 1, te.entity_id
          from timeline_events te left join landing_pages lp on lp.id::text = te.data ->> 'pageId' and lp.account_id = ${acc}
          where te.account_id = ${acc} and te.kind = 'form' and te.entity_type = 'contact' and te.data ->> 'pageId' is not null
        ) pg`,
        where: sql`true`,
        entity: sql`pg.contact_id`,
        date: sql`pg.at`,
        fields: {
          day: sql`pg.at`,
          page: sql`pg.page`,
          from: sql`pg.source`,
          visits: sql`pg.visits`,
          submissions: sql`pg.submissions`,
        },
        ready: {
          visits: sql`coalesce(sum(pg.visits), 0)`,
          people: sql`coalesce(sum(pg.people), 0)`,
          submissions: sql`coalesce(sum(pg.submissions), 0)`,
          rate: sql`100.0 * sum(pg.submissions) / nullif(sum(pg.visits), 0)`,
        },
      }
    case 'social': {
      // One row per post and channel; the numbers written by hand belong to the post, so they sit on its first channel
      // only (summed once). Visits come from the landing visits tagged with the post (utm_content).
      const due = sql`(sx.status = 'scheduled' and sx.scheduled_at <= now())`
      const onTime = sql`(sx.status = 'published' and sx.published_at <= sx.scheduled_at + interval '1 day')`
      const stat = (k: string) => sql`case when sx.first then (sx.stats ->> ${k})::int end`
      return {
        from: sql`(
          select sp.*, ch.channel, ch.n = 1 as first
          from social_posts sp cross join lateral jsonb_array_elements_text(sp.channels) with ordinality as ch(channel, n)
          where sp.account_id = ${acc}
        ) sx left join (
          select post_id, channel, sum(visits)::int as visits from social_post_visits where account_id = ${acc} group by post_id, channel
        ) sv on sv.post_id = sx.id and sv.channel = sx.channel`,
        where: sql`sx.scheduled_at is not null`,
        entity: sql`null::uuid`,
        date: local(sql`sx.scheduled_at`),
        fields: {
          scheduled_at: local(sql`sx.scheduled_at`),
          published_at: local(sql`sx.published_at`),
          post: sql`sx.title`,
          channel: sql`sx.channel`,
          state: sql`case when ${due} and sx.scheduled_at < now() - interval '2 days' then 'late' when ${due} then 'due' else sx.status end`,
          owner: sql`coalesce(public.member_email(sx.account_id, sx.owner_user_id), 'Nessuno')`,
          on_time: sql`${onTime}::text`,
          visits: sql`coalesce(sv.visits, 0)`,
          reach: stat('reach'),
          likes: stat('likes'),
          comments: stat('comments'),
          shares: stat('shares'),
        },
        ready: {
          posts: sql`count(distinct sx.id)`,
          published: sql`count(distinct sx.id) filter (where sx.status = 'published')`,
          on_time_rate: sql`100.0 * count(distinct sx.id) filter (where ${onTime}) / nullif(count(distinct sx.id) filter (where sx.status = 'published'), 0)`,
          visits: sql`coalesce(sum(sv.visits), 0)`,
          reach: sql`coalesce(sum(${stat('reach')}), 0)`,
          likes: sql`coalesce(sum(${stat('likes')}), 0)`,
        },
      }
    }
    case 'products': {
      // Sold (choice 7A): the lines of completed orders and of accepted quotes; a module off leaves its part out.
      const parts: SQL[] = []
      if (o.modules?.orders !== false)
        parts.push(sql`select ol.name, o.ordered_at as sold_at, 'order' as origin, ol.quantity::numeric as quantity,
            (ol.quantity * ol.unit_price_cents)::numeric as cents, o.contact_id
          from order_lines ol join orders o on o.id = ol.order_id
          where ol.account_id = ${acc} and o.account_id = ${acc} and o.status = 'completed' and not ol.is_reward`)
      if (o.modules?.sales !== false)
        parts.push(sql`select ql.name, coalesce(q.answered_at, q.sent_at) as sold_at, 'quote' as origin, ql.quantity::numeric as quantity,
            round(ql.quantity * ql.unit_price_cents * (100 - ql.discount_percent) / 100.0) as cents, q.contact_id
          from quote_lines ql join quotes q on q.id = ql.quote_id
          where ql.account_id = ${acc} and q.account_id = ${acc} and q.deleted_at is null and q.status = 'accepted'`)
      const union = parts.length ? sql.join(parts, sql` union all `) : sql`select null::text as name, null::timestamptz as sold_at, null::text as origin, 0::numeric as quantity, 0::numeric as cents, null::uuid as contact_id where false`
      return {
        from: sql`(${union}) pl`,
        where: sql`true`,
        entity: sql`pl.contact_id`,
        date: local(sql`pl.sold_at`),
        fields: {
          product: tidy(sql`pl.name`),
          sold_at: local(sql`pl.sold_at`),
          origin: sql`pl.origin`,
          quantity: sql`pl.quantity`,
          amount: euro(sql`pl.cents`),
        },
        ready: {
          customers: sql`count(distinct pl.contact_id)`,
          sold: sql`coalesce(sum(pl.quantity), 0)`,
          revenue: euro(sql`coalesce(sum(pl.cents), 0)`),
        },
      }
    }
    case 'product_pairs':
      return {
        from: sql`order_lines pa join order_lines pb on pb.order_id = pa.order_id and pb.account_id = ${acc}
          and ${tidy(sql`pa.name`)} < ${tidy(sql`pb.name`)} join orders on orders.id = pa.order_id`,
        where: sql`pa.account_id = ${acc} and orders.account_id = ${acc} and orders.status = 'completed' and not pa.is_reward and not pb.is_reward`,
        entity: sql`orders.contact_id`,
        date: local(sql`orders.ordered_at`),
        fields: {
          pair: sql`${tidy(sql`pa.name`)} || ' + ' || ${tidy(sql`pb.name`)}`,
          ordered_at: local(sql`orders.ordered_at`),
        },
        ready: { orders: sql`count(distinct orders.id)` },
      }
    case 'lists':
      return {
        from: sql`list_subscriptions join mailing_lists ml on ml.id = list_subscriptions.list_id`,
        where: sql`list_subscriptions.account_id = ${acc}`,
        entity: sql`list_subscriptions.contact_id`,
        date: local(sql`coalesce(list_subscriptions.subscribed_at, list_subscriptions.created_at)`),
        fields: {
          subscribed_at: local(sql`coalesce(list_subscriptions.subscribed_at, list_subscriptions.created_at)`),
          list: sql`ml.name`,
          status: sql`list_subscriptions.status`,
          origin: sql`list_subscriptions.source`,
        },
        ready: {
          subscribed: sql`count(*) filter (where list_subscriptions.status = 'subscribed')`,
          unsubscribed: sql`count(*) filter (where list_subscriptions.status = 'unsubscribed')`,
        },
      }
  }
}

/** Start and end (Rome-local timestamps) of a period; null for "sempre". */
export function periodBounds(period: NonNullable<ReportSpec['period']>, now: Date, previous = false): { from: SQL; to: SQL } | null {
  const n = sql`(${now.toISOString()}::timestamptz at time zone ${ROME})`
  if ('from' in period) {
    const from = sql`${period.from}::date::timestamp`
    const to = sql`(${period.to}::date + 1)::timestamp`
    if (!previous) return { from, to }
    const len = sql`(${to} - ${from})`
    return { from: sql`(${from} - ${len})`, to: from }
  }
  const back: Record<Exclude<PeriodPreset, 'tutto' | 'anno'>, string> = { '7g': '7 days', '30g': '30 days', '90g': '90 days', '12m': '12 months' }
  if (period.preset === 'tutto') return null
  if (period.preset === 'anno') {
    const start = sql`date_trunc('year', ${n})`
    return previous ? { from: sql`(${start} - interval '1 year')`, to: sql`(${n} - interval '1 year')` } : { from: start, to: n }
  }
  const len = sql.raw(`interval '${back[period.preset]}'`)
  return previous ? { from: sql`(${n} - ${len} - ${len})`, to: sql`(${n} - ${len})` } : { from: sql`(${n} - ${len})`, to: n }
}

function splitSql(s: Split, src: Source): SQL {
  const col = src.fields[s.field]
  if (!col) throw new Error(`campo sconosciuto: ${s.field}`)
  if (s.grain) return sql`date_trunc(${s.grain}, ${col})::date::text`
  if (s.bands) {
    const whens = s.bands.map((b, i) => sql`when ${col} < ${b} then ${i}`)
    return sql`(case when ${col} is null then null ${sql.join(whens, sql` `)} else ${s.bands.length} end)::text`
  }
  return sql`(${col})::text`
}

function measureSql(spec: ReportSpec, src: Source): SQL {
  const m = spec.measure
  if ('ready' in m) {
    const r = src.ready[m.ready]
    if (!r) throw new Error(`misura sconosciuta: ${m.ready}`)
    return r
  }
  if (m.op === 'count') return sql`count(*)`
  const col = src.fields[m.field]
  if (!col) throw new Error(`campo sconosciuto: ${m.field}`)
  return sql`${sql.raw(m.op)}(${col})`
}

function base(spec: ReportSpec, o: CompileOpts, customTypes: Record<string, string>) {
  const src = sourceSql(spec.source, o, customTypes)
  const used = new Set([...spec.split.map(s => s.field), 'field' in spec.measure ? spec.measure.field : ''])
  const joins = Object.entries(src.joins ?? {})
    .filter(([k]) => used.has(k))
    .map(([, j]) => j)
  const where: SQL[] = [src.where]
  const period = o.period ?? spec.period
  const bounds = period ? periodBounds(period, o.now, o.previous) : null
  if (bounds) where.push(sql`${src.date} >= ${bounds.from} and ${src.date} < ${bounds.to}`)
  if (o.entityFilter) {
    where.push(
      spec.source === 'contacts' || spec.source === 'companies'
        ? o.entityFilter
        : spec.source === 'seo'
          ? sql`exists (select 1 from companies where companies.id = ${src.entity} and companies.account_id = ${o.accountId} and ${o.entityFilter})`
          : sql`exists (select 1 from contacts where contacts.id = ${src.entity} and contacts.account_id = ${o.accountId} and ${o.entityFilter})`,
    )
  }
  if (spec.only) {
    const col = src.fields[spec.only.field]
    if (!col) throw new Error(`campo sconosciuto: ${spec.only.field}`)
    where.push(sql`(${col})::text in (${sql.join(
      spec.only.values.map(v => sql`${v}`),
      sql`, `,
    )})`)
  }
  if (o.listId) {
    where.push(
      sql`exists (select 1 from list_subscriptions ls where ls.account_id = ${o.accountId} and ls.list_id = ${o.listId} and ls.contact_id = ${src.entity} and ls.status = 'subscribed')`,
    )
  }
  return { src, from: sql`${src.from} ${sql.join(joins, sql` `)}`, where }
}

/** The query of a report: one row per group, `k0`, `k1` (text keys) and `v` (the number). */
export function compileReport(spec: ReportSpec, o: CompileOpts, customTypes: Record<string, string> = {}): SQL {
  const { src, from, where } = base(spec, o, customTypes)
  const keys = spec.split.map((s, i) => sql`${splitSql(s, src)} as ${sql.raw(`k${i}`)}`)
  const select = [...keys, sql`(${measureSql(spec, src)})::float8 as v`]
  const groupBy = spec.split.length ? sql` group by ${sql.raw(spec.split.map((_, i) => String(i + 1)).join(', '))}` : sql``
  const orderBy = spec.top
    ? sql` order by v desc nulls last, 1 nulls last`
    : spec.split.length
      ? sql` order by ${sql.raw(spec.split.map((_, i) => `${i + 1} nulls last`).join(', '))}`
      : sql``
  const limit = spec.top ? Math.min(spec.top, o.limit) : o.limit
  return sql`select ${sql.join(select, sql`, `)} from ${from} where ${sql.join(where, sql` and `)}${groupBy}${orderBy} limit ${limit}`
}

/**
 * The people (or companies) behind one bar, slice or cell: the rows of the report whose divisions have these keys.
 * Gives `id` only; the caller reads names with its own rights.
 */
export function compilePeople(spec: ReportSpec, o: CompileOpts, keys: (string | null)[], customTypes: Record<string, string> = {}): SQL {
  const { src, from, where } = base(spec, o, customTypes)
  spec.split.forEach((s, i) => {
    if (i >= keys.length) return
    const k = keys[i]
    where.push(k === null ? sql`${splitSql(s, src)} is null` : sql`${splitSql(s, src)} = ${k}`)
  })
  return sql`select distinct ${src.entity} as id from ${from} where ${sql.join(where, sql` and `)} and ${src.entity} is not null limit ${o.limit}`
}

/** Whether a source has any row at all for the account ("Report pronti" says what to do when it has none). */
export function compileExists(key: SourceKey, o: Pick<CompileOpts, 'accountId' | 'now' | 'modules'>): SQL {
  const src = sourceSql(key, { ...o, limit: 1 }, {})
  return sql`select exists (select 1 from ${src.from} where ${src.where}) as yes`
}
