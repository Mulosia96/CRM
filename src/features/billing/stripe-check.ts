import type { BillingPeriod, PlanKey } from '@/db/schema'
import { HANDLED_EVENTS, lookupKeyOf } from './events'

// What `npm run stripe:check` looks at (plan tappa 8, Task 13). Only names, amounts and switches are read:
// never customers, cards or payments. The client is passed in, so the checks are tested without Stripe.

export type CheckLine = { ok: boolean; warn?: boolean; text: string; fix?: string }

type Price = { lookup_key: string | null; unit_amount: number | null; currency: string; recurring: { interval: string } | null; active: boolean }
type Endpoint = { url: string; status: string; enabled_events: string[] }
type MethodSwitch = { available: boolean; display_preference: { value: string | null } } | undefined
type MethodConfig = { active: boolean; is_default: boolean; card?: MethodSwitch; paypal?: MethodSwitch; sepa_debit?: MethodSwitch }

export type StripeReader = {
  prices(lookupKeys: string[]): Promise<Price[]>
  webhookEndpoints(): Promise<Endpoint[]>
  portalConfigured(): Promise<boolean>
  paymentMethods(): Promise<MethodConfig[]>
}

export type PlanPrice = { key: PlanKey; name: string; monthlyCents: number; yearlyCents: number }

const euro = (cents: number) => (cents / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })

/** The variables, before calling Stripe. */
export function checkEnv(env: Record<string, string | undefined>): CheckLine[] {
  const key = env.STRIPE_SECRET_KEY ?? ''
  const hook = env.STRIPE_WEBHOOK_SECRET ?? ''
  const site = env.NEXT_PUBLIC_SITE_URL ?? ''
  return [
    key.startsWith('sk_test_') || key.startsWith('rk_test_')
      ? { ok: true, text: 'Chiave segreta di prova presente' }
      : key.startsWith('sk_live_') || key.startsWith('rk_live_')
        ? { ok: true, warn: true, text: 'Chiave segreta VERA (pagamenti reali): usala solo quando si vende davvero' }
        : { ok: false, text: 'STRIPE_SECRET_KEY manca o non è una chiave di Stripe', fix: 'Stripe → Sviluppatori → Chiavi API → Chiave segreta (sk_test_…)' },
    hook.startsWith('whsec_')
      ? { ok: true, text: 'Chiave del webhook presente' }
      : { ok: false, text: 'STRIPE_WEBHOOK_SECRET manca', fix: 'Stripe → Sviluppatori → Webhook → il tuo endpoint → Chiave di firma (whsec_…)' },
    env.BILLING_PROVIDER === 'stripe'
      ? { ok: true, text: 'BILLING_PROVIDER=stripe: il CRM usa Stripe' }
      : { ok: false, text: 'BILLING_PROVIDER non è "stripe": il CRM usa ancora il pagamento finto', fix: 'Metti BILLING_PROVIDER=stripe' },
    site.startsWith('https://')
      ? { ok: true, text: `Indirizzo del CRM: ${site}` }
      : { ok: false, text: 'NEXT_PUBLIC_SITE_URL non è un indirizzo https: Stripe non può chiamare il webhook', fix: 'Metti l’indirizzo pubblico del CRM' },
  ]
}

/** Prices, webhook, customer portal and payment methods on the Stripe account. */
export async function checkStripe(s: StripeReader, plans: PlanPrice[], siteUrl: string): Promise<CheckLine[]> {
  const lines: CheckLine[] = []
  const wanted = plans.flatMap(p =>
    (['month', 'year'] as BillingPeriod[]).map(period => ({
      plan: p,
      period,
      key: lookupKeyOf(p.key, period),
      cents: period === 'month' ? p.monthlyCents : p.yearlyCents,
    })),
  )
  const prices = await s.prices(wanted.map(w => w.key))
  for (const w of wanted) {
    const label = `${w.plan.name} ${w.period === 'month' ? 'mensile' : 'annuale'}`
    const p = prices.find(x => x.lookup_key === w.key && x.active)
    if (!p) {
      lines.push({
        ok: false,
        text: `Prezzo ${label} mancante`,
        fix: `Crea un prezzo ricorrente di ${euro(w.cents)} con chiave di ricerca (lookup key) ${w.key}`,
      })
      continue
    }
    const problems = [
      p.recurring?.interval !== w.period && `si rinnova ogni ${p.recurring?.interval ?? 'mai'} invece che ogni ${w.period}`,
      p.currency !== 'eur' && `è in ${p.currency.toUpperCase()} invece che in euro`,
      p.unit_amount !== w.cents && `costa ${euro(p.unit_amount ?? 0)} ma nel CRM costa ${euro(w.cents)}`,
    ].filter(Boolean)
    lines.push(
      problems.length
        ? { ok: false, text: `Prezzo ${label}: ${problems.join(', ')}`, fix: 'Crea un nuovo prezzo giusto e sposta la chiave di ricerca su quello' }
        : { ok: true, text: `Prezzo ${label}: ${euro(w.cents)}` },
    )
  }

  const url = `${siteUrl.replace(/\/$/, '')}/api/billing/webhook`
  const endpoint = (await s.webhookEndpoints()).find(e => e.url === url)
  if (!endpoint) lines.push({ ok: false, text: `Nessun webhook verso ${url}`, fix: 'Stripe → Sviluppatori → Webhook → Aggiungi endpoint con questo indirizzo' })
  else {
    const missing = endpoint.enabled_events.includes('*') ? [] : HANDLED_EVENTS.filter(e => !endpoint.enabled_events.includes(e))
    if (endpoint.status !== 'enabled') lines.push({ ok: false, text: 'Il webhook è spento', fix: 'Riattivalo da Stripe → Sviluppatori → Webhook' })
    else if (missing.length) lines.push({ ok: false, text: `Il webhook non riceve: ${missing.join(', ')}`, fix: 'Aggiungi questi eventi all’endpoint' })
    else lines.push({ ok: true, text: 'Webhook attivo con tutti gli eventi che servono' })
  }

  lines.push(
    (await s.portalConfigured())
      ? { ok: true, text: 'Portale clienti attivo' }
      : { ok: false, text: 'Portale clienti non configurato', fix: 'Stripe → Impostazioni → Fatturazione → Portale clienti: salva la configurazione' },
  )

  const configs = await s.paymentMethods()
  const config = configs.find(c => c.is_default && c.active) ?? configs.find(c => c.active)
  const methods: [keyof MethodConfig, string][] = [
    ['card', 'Carta'],
    ['paypal', 'PayPal'],
    ['sepa_debit', 'Addebito SEPA'],
  ]
  for (const [k, name] of methods) {
    const m = config?.[k] as MethodSwitch
    lines.push(
      m?.available
        ? { ok: true, text: `${name}: acceso` }
        : m?.display_preference.value === 'on'
          ? { ok: false, warn: true, text: `${name}: acceso ma non ancora disponibile (Stripe sta verificando l’account)` }
          : { ok: false, text: `${name}: spento`, fix: 'Stripe → Impostazioni → Pagamenti → Metodi di pagamento: accendilo' },
    )
  }
  return lines
}
