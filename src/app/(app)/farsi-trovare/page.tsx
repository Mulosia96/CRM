import Link from 'next/link'
import { notFound } from 'next/navigation'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { CopyValue, DeleteStudyButton, GiftButtons, PrepareLinkButton, StudiesRefresher, StudyForm, WeeklyForm } from '@/components/growth/growth-controls'
import { withUserDb } from '@/db/client'
import { isPlatformAdmin } from '@/features/admin/guard'
import { accountsByOwnerEmail } from '@/features/admin/service'
import { mailBaseUrl } from '@/features/email/tokens'
import { headline, pct, sectorLabel, sectorPlural, AREA_LEVELS } from '@/features/growth/market'
import { DEFAULT_WEEKLY, getGrowthSettings, linkState, listReferrals, listStudies, STUDIES_PER_DAY } from '@/features/growth/service'
import { STUDY_ERROR_TEXT } from '@/features/growth/worker'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { formatDate, formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Farsi trovare' }

const STATUS = { pending: 'In attesa che diventi cliente', earned: 'Da regalare', given: 'Regalato' } as const

/** Farsi trovare (tappa 17): the link with the free analysis of the site, the market study, the weekly posts, the referrals. */
export default async function GrowthPage() {
  const ctx = await getAppContext()
  if (!ctx.account.modules.growth) notFound()
  guard(ctx, 'settings', 'edit')
  const accountId = ctx.account.id
  const data = await withUserDb(ctx.userId, async tx => ({
    settings: await getGrowthSettings(tx, accountId),
    link: await linkState(tx, accountId),
    studies: await listStudies(tx, accountId),
    referrals: can(ctx.role, 'contacts', 'view') ? await listReferrals(tx, accountId) : [],
  }))
  const admin = await isPlatformAdmin(ctx.userId)
  const owners = admin ? await accountsByOwnerEmail(data.referrals.filter(r => r.status === 'earned' && r.referrerEmail).map(r => r.referrerEmail!)) : new Map()
  const waiting = data.studies.some(s => s.status === 'queued' || s.status === 'running')
  const ready = !!(data.link.formId && data.link.automationId && data.link.fieldsReady)
  const canContacts = can(ctx.role, 'contacts', 'edit')

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        title="Farsi trovare"
        description="Le cose che il CRM fa da solo per portarti nuovi clienti: le richieste dall’analisi gratuita del sito, lo studio di mercato, due post a settimana e il passaparola."
      />

      <Panel title="1. Collegamento con l’analisi gratuita del sito">
        <div className="space-y-3 text-sm">
          <p>
            Chi fa l’analisi sul tuo sito e chiede la bozza gratuita entra qui come contatto, con i punteggi e i problemi trovati. Il CRM gli manda subito un
            grazie, ti crea l’attività “Prepara la bozza” e, se ha detto sì alle email, gli manda un consiglio a settimana per un mese.
          </p>
          {ready ? (
            <>
              <p className="font-medium">Il collegamento è pronto.</p>
              <CopyValue label="CRM_URL" value={mailBaseUrl()} />
              <CopyValue label="CRM_FORM_ID" value={data.link.formId!} />
              <p className="text-muted-foreground">
                Scrivi questi due valori nelle variabili di Netlify del sito (guida: “Farsi trovare”). Richieste negli ultimi 30 giorni: {data.link.requests30}
                {data.link.lastRequestAt && `, l’ultima il ${formatDateTime(data.link.lastRequestAt)}`}.
              </p>
              <p className="text-muted-foreground">
                Le email di consigli sono nell’automazione{' '}
                <Link className="underline" href={`/automazioni/${data.link.automationId}`}>
                  Consigli dopo l’analisi
                </Link>
                : leggile e accendila quando sei pronto. Le email partono solo con il CRM online e il dominio collegato.
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">Un clic prepara i campi, l’etichetta “Richiesta bozza”, il modulo e le email di consigli (spente).</p>
          )}
          {can(ctx.role, 'sites', 'edit') && can(ctx.role, 'automations', 'edit') && <PrepareLinkButton ready={ready} privacyUrl={data.link.privacyUrl} />}
        </div>
      </Panel>

      <Panel title="2. Studio di mercato">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Quante attività di un settore ci sono in una zona d’Italia e quante non hanno un sito. Solo numeri, nessun elenco: ti servono per scegliere dove
            fare le pagine per settore e per i post. Al massimo {STUDIES_PER_DAY} studi al giorno.
          </p>
          <StudyForm />
          <StudiesRefresher waiting={waiting} />
          {data.studies.length === 0 ? (
            <EmptyState title="Ancora nessuno studio" text="Scegli un settore e una zona: per esempio Ristoranti a Vasto, o B&B in Abruzzo." />
          ) : (
            <ul className="divide-y rounded-xl border text-sm">
              {data.studies.map(s => {
                const label = `${sectorLabel(s.sector, s.osmTag)} – ${s.area}`
                const c = s.counts
                return (
                  <li key={s.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                    <div className="min-w-0 space-y-1">
                      <p className="font-medium">
                        {label} <span className="font-normal text-muted-foreground">({AREA_LEVELS[s.areaLevel].label.toLowerCase()})</span>
                      </p>
                      {s.status === 'done' && c ? (
                        <>
                          <p>{headline(c, sectorPlural(s.sector), s.area)}.</p>
                          {c.total > 0 && (
                            <p className="text-muted-foreground">
                              Con un sito {c.withSite} ({pct(c.withSite, c.total)}%) · solo social {c.socialOnly} · niente {c.nothing}
                              {c.sample && c.sample.analysed > 0 && (
                                <>
                                  {' '}
                                  · su {c.sample.analysed} siti provati: punteggio medio {c.sample.avgScore}, {c.sample.noHttps} senza lucchetto,{' '}
                                  {c.sample.notMobile} non adatti al telefono
                                </>
                              )}
                            </p>
                          )}
                          {c.total === 0 && <p className="text-muted-foreground">{STUDY_ERROR_TEXT.zona}</p>}
                        </>
                      ) : s.status === 'failed' ? (
                        <p className="text-destructive">{STUDY_ERROR_TEXT[s.errorCode ?? 'servizio'] ?? STUDY_ERROR_TEXT.servizio}</p>
                      ) : (
                        <p role="status" className="text-muted-foreground">
                          {s.status === 'running' ? 'Sto contando…' : 'In coda…'}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">{formatDate(s.createdAt)}</p>
                    </div>
                    <DeleteStudyButton id={s.id} label={label} />
                  </li>
                )
              })}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Dati ©{' '}
            <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              contributori di OpenStreetMap
            </a>
            , licenza ODbL. Le attività non segnate su OpenStreetMap non sono contate: i numeri sono una stima per difetto.
          </p>
        </div>
      </Panel>

      {can(ctx.role, 'social', 'view') && (
        <Panel title="3. Due post a settimana">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Ogni lunedì mattina il CRM mette nel{' '}
              <Link className="underline" href="/social">
                calendario social
              </Link>{' '}
              due post pronti: un dato dei tuoi studi di mercato, un consiglio o un invito all’analisi gratuita. Il CRM non pubblica da solo: all’ora del post
              ti arriva il promemoria con il testo da copiare.
            </p>
            <WeeklyForm initial={{ ...DEFAULT_WEEKLY, ...data.settings.weekly }} canSend={can(ctx.role, 'social', 'send')} />
            {data.settings.lastWeek && <p className="text-xs text-muted-foreground">Ultima settimana preparata: dal {formatDate(data.settings.lastWeek)}.</p>}
          </div>
        </Panel>
      )}

      {can(ctx.role, 'contacts', 'view') && (
        <Panel title="4. Passaparola" id="regali">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Ogni cliente ha un codice (dalla sua scheda, “Crea il codice”). Chi arriva sul sito con il link che contiene il codice e diventa cliente fa
              guadagnare un mese di CRM e della suite in regalo a chi l’ha mandato. Il regalo lo dai tu, con un clic.
            </p>
            {data.referrals.length === 0 ? (
              <EmptyState title="Ancora nessun passaparola" text="Quando qualcuno arriva con un codice, lo trovi qui." />
            ) : (
              <ul className="divide-y rounded-xl border text-sm">
                {data.referrals.map(r => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div className="min-w-0">
                      <p>
                        <Link className="font-medium underline" href={`/contatti/${r.referrerId}`}>
                          {r.referrerName}
                        </Link>{' '}
                        ha portato{' '}
                        <Link className="underline" href={`/contatti/${r.referredId}`}>
                          {r.referredName}
                        </Link>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {STATUS[r.status]}
                        {r.givenAt && ` il ${formatDate(r.givenAt)}`}
                      </p>
                    </div>
                    {r.status === 'earned' && canContacts && (
                      <GiftButtons id={r.id} canGiveMonth={admin && !!r.referrerEmail && owners.has(r.referrerEmail.toLowerCase())} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      )}
    </div>
  )
}
