import { guard } from '@/lib/guard'
import { can } from '@/features/members/permissions'
import Link from 'next/link'
import { withUserDb } from '@/db/client'
import type { AuditAction } from '@/db/schema'
import { listAudit } from '@/features/audit/record'
import { listMembers } from '@/features/members/service'
import { getAppContext } from '@/lib/context'
import { formatDateTime } from '@/lib/format'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Registro delle attività' }

const ACTION_LABEL: Record<AuditAction, string> = {
  export: 'Esportazione',
  bulk_delete: 'Eliminazione multipla',
  bulk_update: 'Modifica multipla',
  import: 'Import',
  undo: 'Annullamento',
  erase_person: 'Eliminazione definitiva di una persona',
  export_person: 'Esportazione dei dati di una persona',
  member_invited: 'Invito di un utente',
  member_role_changed: 'Cambio di ruolo',
  member_removed: 'Rimozione di un utente',
  role_created: 'Nuovo ruolo',
  role_updated: 'Ruolo modificato',
  role_deleted: 'Ruolo cancellato',
  modules_changed: 'Parti del CRM cambiate',
  stage_rules_changed: 'Regole delle fasi cambiate',
  custom_field_deleted: 'Campo personalizzato eliminato',
  account_export: 'Esportazione completa dei dati',
  site_key_created: 'Nuova chiave per un sito',
  site_key_revoked: 'Chiave di un sito revocata',
  automation_activated: 'Automazione accesa',
  automation_paused: 'Automazione in pausa',
  automation_resumed: 'Automazione ripresa',
  automation_off: 'Automazione spenta',
  automation_changed: 'Automazione accesa modificata',
  report_created: 'Report creato',
  report_deleted: 'Report eliminato',
  dashboard_created: 'Dashboard creata',
  dashboard_shared: 'Dashboard mostrata ad altri ruoli',
  dashboard_deleted: 'Dashboard eliminata',
  deal_created: 'Trattativa creata',
  deal_stage_changed: 'Trattativa spostata di fase',
  deal_won: 'Trattativa vinta',
  deal_lost: 'Trattativa persa',
  deal_deleted: 'Trattativa eliminata',
  quote_sent: 'Preventivo inviato',
  quote_answered: 'Risposta a un preventivo',
  quote_cancelled: 'Preventivo annullato',
  catalog_changed: 'Prodotti modificati',
  business_changed: 'Dati dell’attività modificati',
  pipeline_changed: 'Percorsi di vendita modificati',
  legal_accepted: 'Condizioni e accordo sui dati accettati',
  plan_changed: 'Piano cambiato',
  payment_failed: 'Pagamento non riuscito',
  subscription_cancelled: 'Abbonamento disdetto',
  subscription_resumed: 'Abbonamento riattivato',
  support_access_granted: 'Accesso dell’assistenza concesso',
  support_access_revoked: 'Accesso dell’assistenza tolto',
  support_access_used: 'L’assistenza è entrata nell’account',
  account_changed_by_admin: 'Account cambiato dall’assistenza',
  ai_settings_changed: 'Assistente IA acceso, spento o tono cambiato',
  ai_draft_used: 'Bozza dell’assistente usata',
  ai_changes_saved: 'Modifiche dell’assistente salvate',
  ai_segments_saved: 'Gruppi proposti dall’assistente salvati',
}

const DRAFT_KIND: Record<string, string> = { campaign: 'campagna', automation: 'automazione', quote: 'sollecito di un preventivo', reply: 'risposta a una persona' }

/** A few words more for the entries of the assistant: how many contacts or groups, which kind of draft. */
function aiDetail(action: string, details: unknown): string | null {
  const d = (details ?? {}) as { count?: unknown; kind?: unknown }
  if (action === 'ai_changes_saved' && typeof d.count === 'number') return d.count === 1 ? '1 contatto' : `${d.count} contatti`
  if (action === 'ai_segments_saved' && typeof d.count === 'number') return d.count === 1 ? '1 gruppo' : `${d.count} gruppi`
  if (action === 'ai_draft_used' && typeof d.kind === 'string') return DRAFT_KIND[d.kind] ?? null
  return null
}

export default async function AuditPage({ searchParams }: PageProps<'/impostazioni/registro'>) {
  const ctx = await getAppContext()
  guard(ctx, 'settings', 'edit')
  const { azione } = await searchParams
  const action = typeof azione === 'string' && azione in ACTION_LABEL ? (azione as AuditAction) : undefined

  if (!can(ctx.role, 'settings', 'edit')) {
    return (
      <div className="mx-auto max-w-3xl p-4 md:p-6">
        <PageHeader
          back={{ href: '/impostazioni', label: 'Impostazioni' }}
          title="Registro delle attività"
          description="Solo il titolare può vedere il registro."
        />
      </div>
    )
  }

  const [entries, members] = await Promise.all([
    withUserDb(ctx.userId, tx => listAudit(tx, ctx.account.id, { action })),
    listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }),
  ])
  const emailOf = new Map(members.map(m => [m.userId, m.email]))

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title={<>Registro delle attività</>}
        description={<>Chi ha esportato, eliminato o cambiato qualcosa di importante. Le voci non si possono modificare.</>}
      />
      <nav aria-label="Filtra per azione" className="flex flex-wrap gap-2 text-sm">
        <Link href="/impostazioni/registro" className={!action ? 'font-medium underline' : 'text-muted-foreground'}>
          Tutto
        </Link>
        {(Object.keys(ACTION_LABEL) as AuditAction[]).map(a => (
          <Link key={a} href={`/impostazioni/registro?azione=${a}`} className={action === a ? 'font-medium underline' : 'text-muted-foreground'}>
            {ACTION_LABEL[a]}
          </Link>
        ))}
      </nav>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {entries.length === 0 && <li className="p-3 text-sm text-muted-foreground">Nessuna voce.</li>}
        {entries.map(e => (
          <li key={e.id} className="p-3">
            <p className="font-medium">
              {ACTION_LABEL[e.action] ?? e.action}
              {aiDetail(e.action, e.details) && <span className="font-normal text-muted-foreground"> ({aiDetail(e.action, e.details)})</span>}
            </p>
            <p className="text-sm text-muted-foreground">
              {formatDateTime(e.createdAt)} · {e.actorUserId ? (emailOf.get(e.actorUserId) ?? 'utente non più presente') : 'sistema'}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
