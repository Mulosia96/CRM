import { LEVEL_LABEL, type LevelKey } from '@/features/loyalty/rules'
import { STAGE_LABEL } from '@/features/stages/stages'
import type { Step, Trigger } from './schema'

// The start and the steps in words, for the schema and the summaries (no "trigger", "workflow" or "node").

export type Names = {
  lists?: Record<string, string>
  segments?: Record<string, string>
  tags?: Record<string, string>
  forms?: Record<string, string>
  rewards?: Record<string, string>
  campaigns?: Record<string, string>
  emails?: Record<string, string>
  users?: Record<string, string>
  fields?: Record<string, string>
  events?: Record<string, string>
}

const q = (v: string | undefined, fallback: string) => (v ? `“${v}”` : fallback)
const days = (n: number) => (n === 1 ? '1 giorno' : `${n} giorni`)
const before = (n: number) => (n === 0 ? 'il giorno stesso' : `${days(n)} prima`)

export function describeTrigger(t: Trigger, n: Names = {}): string {
  switch (t.type) {
    case 'list_joined':
      return `Quando una persona si iscrive alla lista ${q(n.lists?.[t.listId], 'scelta')}`
    case 'segment_entered':
      return `Quando una persona entra nel segmento ${q(n.segments?.[t.segmentId], 'scelto')}`
    case 'form_submitted':
      return t.formId ? `Quando una persona compila il modulo ${q(n.forms?.[t.formId], 'scelto')}` : 'Quando una persona compila un modulo del sito'
    case 'tag_added':
      return `Quando una persona riceve l’etichetta ${q(n.tags?.[t.tagId], 'scelta')}`
    case 'stage_changed':
      return t.stage ? `Quando una persona arriva alla fase ${q(STAGE_LABEL[t.stage], '')}` : 'Quando una persona cambia fase'
    case 'birthday':
      return `Per il compleanno, ${before(t.daysBefore)}`
    case 'anniversary':
      return `Nell’anniversario ${t.of === 'loyalty' ? 'dell’iscrizione alla fedeltà' : 'del primo acquisto'}, ${before(t.daysBefore)}`
    case 'date_field':
      return `Alla data del campo ${q(n.fields?.[t.fieldKey], t.fieldKey)}, ${before(t.daysBefore)}${t.yearly ? ', ogni anno' : ''}`
    case 'points_reached':
      return `Quando una persona arriva a ${t.points} punti`
    case 'reward_unlocked':
      return t.rewardId ? `Quando una persona sblocca il premio ${q(n.rewards?.[t.rewardId], 'scelto')}` : 'Quando una persona sblocca un premio'
    case 'level_up':
      return t.level ? `Quando una persona sale al livello ${LEVEL_LABEL[t.level as LevelKey] ?? t.level}` : 'Quando una persona sale di livello'
    case 'first_order':
      return 'Al primo ordine di una persona'
    case 'order_completed':
      return 'A ogni ordine completato'
    case 'no_order_for':
      return `Quando una persona non compra da ${days(t.days)}`
    case 'clicked_campaign':
      return t.campaignId ? `Quando una persona clicca la campagna ${q(n.campaigns?.[t.campaignId], 'scelta')}` : 'Quando una persona clicca una campagna'
    case 'inactive_email':
      return `Quando una persona non apre né clicca le ultime ${t.emails} email`
    case 'audience': {
      const parts = [...t.lists.map(id => n.lists?.[id] ?? 'una lista'), ...t.segments.map(id => n.segments?.[id] ?? 'un segmento')]
      return parts.length ? `A chi è in ${parts.map(p => `“${p}”`).join(', ')}` : 'Scegli a chi va'
    }
    case 'quote_no_reply':
      return `Quando un preventivo è senza risposta da ${days(t.days)}`
    case 'deal_stuck':
      return `Quando una trattativa è ferma da ${days(t.days)}`
    case 'contract_ending': {
      const what = t.kind ? `un contratto “${t.kind}”` : 'un contratto'
      return t.days === 0 ? `Il giorno in cui finisce ${what}` : `Quando ${what} finisce tra ${days(t.days)}`
    }
    case 'event_date': {
      const who = t.statuses.map(x => EVENT_PEOPLE[x]).join(', ').replace(/, ([^,]*)$/, ' e $1')
      const what = t.eventId ? `dell’evento ${q(n.events?.[t.eventId], 'scelto')}` : 'di ogni evento'
      const at = t.when === 'before' ? (t.days === 0 ? 'il giorno dell’inizio' : `${days(t.days)} prima dell’inizio`) : t.days === 0 ? 'il giorno della fine' : `${days(t.days)} dopo la fine`
      return `Per ${who} ${what}, ${at}`
    }
    case 'manual':
      return 'Quando la metti a mano, dalla scheda della persona o dall’elenco dei contatti'
  }
}

const EVENT_PEOPLE = { invited: 'gli invitati', registered: 'gli iscritti', present: 'i presenti' } as const

const WEEKDAY = ['', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica']

export function describeStep(s: Step, n: Names = {}): string {
  switch (s.type) {
    case 'email':
      return `Manda l’email ${q(n.emails?.[s.emailId], '')}`.trim()
    case 'wait': {
      if (s.until) {
        const when = s.weekday ? `${WEEKDAY[s.weekday]} alle ${s.until}` : `le ${s.until}`
        const after = s.days ? `${days(s.days)}, poi ` : ''
        return `Aspetta ${after}fino a ${when}`
      }
      const parts = [s.days ? days(s.days) : '', s.hours ? (s.hours === 1 ? '1 ora' : `${s.hours} ore`) : ''].filter(Boolean)
      return `Aspetta ${parts.join(' e ')}`
    }
    case 'branch':
      return 'Se… allora…'
    case 'tag':
      return `${s.action === 'add' ? 'Aggiungi' : 'Togli'} l’etichetta ${q(n.tags?.[s.tagId], '')}`.trim()
    case 'stage':
      return `Metti nella fase ${q(STAGE_LABEL[s.stage], '')}`
    case 'list':
      return `${s.action === 'subscribe' ? 'Iscrivi alla' : 'Togli dalla'} lista ${q(n.lists?.[s.listId], '')}`.trim()
    case 'notify': {
      const who =
        'role' in s.to ? (s.to.role === 'owner' ? 'il titolare' : 'chi manda le campagne') : s.to.userIds.map(id => n.users?.[id] ?? 'un collega').join(', ')
      return `Avvisa ${who}: “${s.message}”`
    }
    case 'reminder': {
      const who =
        s.assignTo === 'deal_owner' ? 'al responsabile della trattativa' : s.assignTo === 'owner' ? 'al titolare' : `a ${n.users?.[s.assignTo] ?? 'un collega'}`
      const when = s.inDays === 0 ? 'per oggi' : s.inDays === 1 ? 'per domani' : `fra ${days(s.inDays)}`
      return `Promemoria ${when} ${who}: “${s.title}”`
    }
    case 'task': {
      const who =
        s.assignTo === 'deal_owner' ? 'al responsabile della trattativa' : s.assignTo === 'owner' ? 'al titolare' : `a ${n.users?.[s.assignTo] ?? 'un collega'}`
      const when = s.inDays === 0 ? 'per oggi' : s.inDays === 1 ? 'per domani' : `fra ${days(s.inDays)}`
      return `Attività ${when} ${who}: “${s.title}”`
    }
    case 'end':
      return 'Fine'
  }
}
