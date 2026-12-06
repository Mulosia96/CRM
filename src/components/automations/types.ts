/** What the editor of an automation can point to, with names (the ids stay in the saved JSON). */
export type Option = { id: string; name: string }
export type Choices = {
  lists: Option[]
  segments: Option[]
  tags: Option[]
  forms: Option[]
  rewards: Option[]
  campaigns: Option[]
  emails: Option[]
  users: Option[]
  dateFields: Option[]
  levels: Option[]
  /** Events of the CRM, with their dates in the name. */
  events: Option[]
}
export type Allowed = {
  tags: boolean
  lists: boolean
  loyalty: boolean
  orders: boolean
  campaigns: boolean
  sales: boolean
  tasks: boolean
  events: boolean
  contracts?: boolean
}

export const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm disabled:opacity-50'

/** Names by id, for describeTrigger and describeStep. */
export function namesOf(c: Choices) {
  const m = (o: Option[]) => Object.fromEntries(o.map(x => [x.id, x.name]))
  return {
    lists: m(c.lists),
    segments: m(c.segments),
    tags: m(c.tags),
    forms: m(c.forms),
    rewards: m(c.rewards),
    campaigns: m(c.campaigns),
    emails: m(c.emails),
    users: m(c.users),
    fields: m(c.dateFields),
    events: m(c.events),
  }
}
