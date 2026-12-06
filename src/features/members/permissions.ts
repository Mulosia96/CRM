import { fail, type ActionResult } from '@/lib/action-result'

// Roles and permissions (design 2026-11-02 §4). No 'server-only': the role editor uses it too.

export const AREAS = [
  'contacts',
  'segments',
  'orders',
  'sales',
  'products',
  'tasks',
  'loyalty_desk',
  'loyalty_rules',
  'campaigns',
  'lists',
  'automations',
  'reports',
  'sites',
  'seo',
  'social',
  'settings',
] as const
export type Area = (typeof AREAS)[number]

export const ACTIONS = ['view', 'edit', 'delete', 'export', 'send'] as const
export type Action = (typeof ACTIONS)[number]

export const AREA_LABEL: Record<Area, string> = {
  contacts: 'Contatti e aziende',
  segments: 'Segmenti',
  orders: 'Ordini',
  sales: 'Trattative, preventivi e contratti',
  products: 'Prodotti',
  tasks: 'Attività del team',
  loyalty_desk: 'Fedeltà: cassa e punti',
  loyalty_rules: 'Fedeltà: regole e premi',
  campaigns: 'Email e campagne',
  lists: 'Mailing list',
  automations: 'Automazioni',
  reports: 'Report e dashboard',
  sites: 'Sito, moduli e landing page',
  seo: 'Analisi SEO',
  social: 'Social',
  settings: 'Impostazioni',
}

export const ACTION_LABEL: Record<Action, string> = {
  view: 'Vedere',
  edit: 'Creare e modificare',
  delete: 'Cancellare',
  export: 'Esportare',
  send: 'Inviare o accendere',
}

/** Which actions make sense for each area; the others are never saved. */
export const ALLOWED: Record<Area, Action[]> = {
  contacts: ['view', 'edit', 'delete', 'export'],
  segments: ['view', 'edit', 'delete', 'export'],
  orders: ['view', 'edit', 'export'],
  sales: ['view', 'edit', 'delete', 'export', 'send'],
  products: ['view', 'edit', 'delete', 'export'],
  tasks: ['view', 'edit', 'delete'],
  loyalty_desk: ['view', 'edit'],
  loyalty_rules: ['view', 'edit'],
  campaigns: ['view', 'edit', 'delete', 'export', 'send'],
  lists: ['view', 'edit', 'delete', 'export'],
  automations: ['view', 'edit', 'delete', 'send'],
  reports: ['view', 'edit', 'delete', 'export'],
  sites: ['view', 'edit', 'send'],
  seo: ['view', 'edit', 'delete', 'export'],
  social: ['view', 'edit', 'delete', 'export', 'send'],
  settings: ['view', 'edit', 'export'],
}

export type PermissionSet = Partial<Record<Area, Action[]>>

export type PresetKey = 'titolare' | 'responsabile' | 'collaboratore' | 'cassa' | 'marketing' | 'sola_lettura'

const all = (...areas: Area[]): PermissionSet => Object.fromEntries(areas.map(a => [a, [...ALLOWED[a]]]))

export const PRESETS: Record<PresetKey, { name: string; permissions: PermissionSet }> = {
  titolare: { name: 'Titolare', permissions: all(...AREAS) },
  responsabile: { name: 'Responsabile', permissions: all(...AREAS) },
  collaboratore: {
    name: 'Collaboratore',
    permissions: {
      contacts: ['view', 'edit'],
      segments: ['view', 'edit', 'delete'],
      orders: ['view', 'edit'],
      sales: ['view', 'edit', 'send'],
      products: ['view', 'edit'],
      tasks: ['view', 'edit'],
      loyalty_desk: ['view', 'edit'],
      loyalty_rules: ['view'],
      campaigns: ['view', 'edit', 'delete', 'send'],
      lists: ['view', 'edit', 'delete'],
      automations: ['view', 'edit'],
      reports: ['view'],
      sites: ['view'],
      seo: ['view'],
      social: ['view', 'edit'],
      settings: ['view'],
    },
  },
  cassa: {
    name: 'Cassa / banco',
    permissions: { contacts: ['view', 'edit'], orders: ['view', 'edit'], loyalty_desk: ['view', 'edit'], products: ['view'], tasks: ['view', 'edit'] },
  },
  marketing: {
    name: 'Marketing',
    permissions: {
      contacts: ['view', 'edit', 'export'],
      ...all('segments', 'lists', 'reports', 'campaigns', 'automations', 'sites'),
      seo: ['view', 'edit', 'export'],
      // Social (tappa 16): everything but deleting the posts of the others (without "delete" only one's own).
      social: ['view', 'edit', 'export', 'send'],
      products: ['view'],
      tasks: ['view', 'edit'],
    },
  },
  sola_lettura: { name: 'Solo lettura', permissions: Object.fromEntries(AREAS.map(a => [a, ['view']])) },
}

/** The role of the signed-in person in the account they are working in, read from the database at every request. */
/** `readOnly`: the account does not pay or its trial ended (plan tappa 8): only "view" and "export", also for the owner. */
/** `support`: a platform admin let in by the owner (plan tappa 8, Task 8), until that moment (ISO). */
export type RoleGrant = {
  roleId: string | null
  name: string
  preset: PresetKey | null
  owner: boolean
  permissions: PermissionSet
  readOnly?: boolean
  support?: { until: string }
}

/** Permissions as they may be saved: only allowed actions, always with "view" when anything else is there. */
export function cleanPermissions(p: unknown): PermissionSet {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return {}
  const out: PermissionSet = {}
  for (const area of AREAS) {
    const raw = (p as Record<string, unknown>)[area]
    if (!Array.isArray(raw)) continue
    const chosen = ALLOWED[area].filter(a => raw.includes(a))
    if (chosen.length === 0) continue
    out[area] = chosen.includes('view') ? chosen : ['view', ...chosen]
  }
  return out
}

/** The support sees and changes everything, but does not export and does not delete (same rule as the database). */
export const SUPPORT_PERMISSIONS: PermissionSet = Object.fromEntries(AREAS.map(a => [a, ALLOWED[a].filter(x => x !== 'export' && x !== 'delete')]))

export function supportGrant(until: Date, readOnly: boolean): RoleGrant {
  return { roleId: null, name: 'Assistenza', preset: null, owner: false, permissions: SUPPORT_PERMISSIONS, readOnly, support: { until: until.toISOString() } }
}

export function grantFor(preset: PresetKey, roleId: string | null = null): RoleGrant {
  return { roleId, name: PRESETS[preset].name, preset, owner: preset === 'titolare', permissions: PRESETS[preset].permissions }
}

export function can(role: RoleGrant, area: Area, action: Action): boolean {
  if (role.readOnly && action !== 'view' && action !== 'export') return false
  return role.owner || (role.permissions[area]?.includes(action) ?? false)
}

export function requirePermission(ctx: { role: RoleGrant }, area: Area, action: Action): ActionResult<never> | null {
  if (ctx.role.readOnly && action !== 'view' && action !== 'export') return fail(READ_ONLY_MESSAGE, 'forbidden')
  return can(ctx.role, area, action) ? null : fail('Il tuo ruolo non permette questa azione', 'forbidden')
}

export const READ_ONLY_MESSAGE = 'Il CRM è in sola lettura: puoi vedere ed esportare, ma non cambiare niente finché non si sceglie un piano'

/** Allowed when the role can do at least one of the pairs (e.g. an order from the orders page or from the cash desk). */
export function requireAnyPermission(ctx: { role: RoleGrant }, ...pairs: [Area, Action][]): ActionResult<never> | null {
  return pairs.some(([area, action]) => can(ctx.role, area, action)) ? null : fail('Il tuo ruolo non permette questa azione', 'forbidden')
}

export function requireOwner(ctx: { role: RoleGrant }): ActionResult<never> | null {
  return ctx.role.owner ? null : fail('Questa azione è riservata al titolare', 'forbidden')
}
