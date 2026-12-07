import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { signToken } from '@/features/email/tokens'
import {
  addContact,
  addDraftCampaign,
  addEvent,
  addStaticSegment,
  addList,
  addOrder,
  addPendingSubscription,
  addSentCampaignEmail,
  addBirthdayAutomation,
  addManualAutomation,
  db,
  grantEmailConsent,
  setModules,
  setTheme,
  subscribe,
} from './seed'

/** WCAG 2 A and AA, as Review Focus 7 of the tappa 3 plan asks. */
async function violations(page: Page) {
  // The email preview is a sandboxed frame without scripts: axe cannot run inside it (it waits forever), and it shows
  // the email, not the CRM.
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('iframe[title="Anteprima dell’email"]').analyze()
  return r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
}

for (const theme of ['dark', 'light'] as const) {
  test(`the report pages have no accessibility violations, theme ${theme}`, async ({ page, loggedInOwner }) => {
    test.setTimeout(120_000)
    const { accountId, userId } = loggedInOwner
    await setModules(accountId, { orders: true })
    await setTheme(userId, theme)
    const anna = await addContact(accountId, { firstName: 'Anna', city: 'Cagliari' })
    await addOrder(accountId, { contactId: anna, totalCents: 2500 })

    await page.goto('/report/pronti')
    expect(await violations(page), 'report pronti').toEqual([])
    await page.goto('/report/pronti/vendite')
    await expect(page.getByText('Carico…')).toHaveCount(0)
    expect(await violations(page), 'report pronto').toEqual([])
    await page.getByRole('button', { name: 'Tienila tra le dashboard' }).click()
    await page.waitForURL('**/report/dashboard/**')
    const dashboard = page.url()
    await expect(page.getByText('Carico…')).toHaveCount(0)
    expect(await violations(page), 'dashboard').toEqual([])
    const report = await page.getByRole('listitem', { name: 'Vendite nel tempo' }).getByRole('link', { name: 'Vendite nel tempo' }).getAttribute('href')

    for (const path of ['/report', '/report/nuovo', report!, dashboard]) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByText('Preparo l’anteprima…')).toHaveCount(0)
      expect(await violations(page), path).toEqual([])
    }
  })

  test(`the main pages have no accessibility violations, theme ${theme}`, async ({ page, loggedInOwner }) => {
    test.setTimeout(120_000)
    const { accountId, userId } = loggedInOwner
    await setModules(accountId, { orders: true, loyalty: true })
    await setTheme(userId, theme)
    const anna = await addContact(accountId, { firstName: 'Anna', phone: '+393451234567', city: 'Cagliari' })
    await addOrder(accountId, { contactId: anna, totalCents: 2500 })
    await addOrder(accountId, { contactId: anna, totalCents: 1200, status: 'pending' })
    const fixed = await addStaticSegment(accountId, 'Cena di Natale', [anna])

    for (const path of [
      '/inizio',
      '/contatti',
      `/contatti/${anna}`,
      '/contatti/fasi',
      '/attivita',
      '/attivita?vista=colonne',
      '/segmenti/nuovo',
      `/segmenti/${fixed}`,
      '/ordini',
      '/fedelta/cassa',
      '/impostazioni',
      '/impostazioni/ruoli',
      '/impostazioni/abbonamento',
      '/impostazioni/abbonamento/prova-portale',
      '/impostazioni/abbonamento/prova-pagamento?piano=pro&periodo=month',
      '/assistenza',
      '/assistenza/nuova',
      '/guida',
      '/guida?q=come%20esporto',
      '/guida/import-export',
    ]) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await violations(page), path).toEqual([])
    }
  })

  test(`the assistant pages have no accessibility violations, theme ${theme}`, async ({ page, loggedInOwner }) => {
    test.setTimeout(180_000)
    const { accountId, userId } = loggedInOwner
    await setTheme(userId, theme)
    await addContact(accountId, { firstName: 'mario', phone: '+393451112222', city: 'milano' })
    await addContact(accountId, { firstName: 'Mario', phone: '+393451112222' })
    const check = async (what: string) => {
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      // Buttons fade back from "disabled" when a request ends: measure the colours once the transitions are over.
      await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'))
      expect((await violations(page)).map(v => `${what} ${v}`)).toEqual([])
    }

    for (const path of ['/impostazioni/assistente', '/contatti/sistema', '/contatti/biglietto', '/contatti/doppioni', '/segmenti/proposte', '/aiuto']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await check(path)
    }

    await page.goto('/contatti')
    await page.getByRole('button', { name: 'Assistente' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await check('assistant panel')
    await page.keyboard.press('Escape')

    await page.goto('/contatti')
    await page.waitForLoadState('networkidle')
    for (const row of await page.getByRole('checkbox', { name: 'Seleziona riga' }).all()) await row.check()
    await page.getByRole('button', { name: 'Fatti aiutare' }).click()
    await page.getByRole('button', { name: 'Proponi le correzioni' }).click()
    await expect(page.getByRole('button', { name: /^Salva \d+ modific/ })).toBeVisible()
    await check('fill dialog')
    await page.keyboard.press('Escape')

    await page.goto('/contatti/sistema')
    await page.getByLabel('L’elenco').fill('Mario Rossi 345 1234567')
    await page.getByRole('button', { name: 'Sistema l’elenco' }).click()
    await expect(page.getByRole('button', { name: 'Continua con l’import' })).toBeVisible()
    await check('tidy result')

    await page.goto('/contatti/biglietto')
    await page.getByLabel('Foto del biglietto').setInputFiles({ name: 'b.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 1]) })
    await page.getByRole('button', { name: 'Leggi il biglietto' }).click()
    await expect(page.getByRole('button', { name: 'Salva il contatto' })).toBeVisible()
    await check('card form')

    await page.goto('/contatti/doppioni')
    await page.getByRole('button', { name: 'Cerca i doppioni' }).click()
    await expect(page.getByRole('button', { name: 'Unisci' })).toBeVisible()
    await check('duplicates')

    await page.goto('/aiuto')
    await page.getByLabel('La tua domanda').fill('come esporto i contatti?')
    await page.getByRole('button', { name: 'Chiedi' }).click()
    await expect(page.getByRole('list', { name: 'Conversazione' })).toBeVisible()
    await check('help chat')
  })

  test(`the sales pages have no accessibility violations, theme ${theme}`, async ({ page, loggedInOwner }) => {
    test.setTimeout(120_000)
    const { accountId, userId } = loggedInOwner
    await setModules(accountId, { sales: true })
    await setTheme(userId, theme)
    await addContact(accountId, { firstName: 'Anna' })

    await page.goto('/trattative/preventivi/nuovo')
    await page.getByLabel('Persona').fill('Ann')
    await page.getByRole('button', { name: /^Anna/ }).click()
    await page.getByRole('button', { name: 'Crea la bozza' }).click()
    await page.waitForURL(/\/preventivi\/[0-9a-f-]{36}$/)
    const quote = new URL(page.url()).pathname

    for (const path of [
      '/trattative',
      '/trattative?vista=tabella',
      '/trattative/nuova',
      '/prodotti',
      '/prodotti/nuovo',
      '/prodotti/importa',
      '/trattative/preventivi',
      quote,
      '/promemoria',
      '/trattative/impostazioni',
      '/impostazioni/attivita',
    ]) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await violations(page), path).toEqual([])
    }
  })

  test(`the email, list and event pages have no accessibility violations, theme ${theme}`, async ({ page, browser, loggedInOwner }) => {
    test.setTimeout(180_000)
    const { accountId, userId } = loggedInOwner
    await setModules(accountId, { campaigns: true, events: true })
    await setTheme(userId, theme)
    const anna = await addContact(accountId, { firstName: 'Anna' })
    await grantEmailConsent(accountId, anna)
    const list = await addList(accountId, 'Newsletter')
    await subscribe(accountId, list, anna)
    const draft = await addDraftCampaign(accountId, 'Novità di novembre', [list])
    const message = await addSentCampaignEmail(accountId, anna, 'anna@example.com', [list])
    const event = await addEvent(accountId, 'Festa di Natale')

    for (const path of [
      '/campagne',
      '/campagne/nuova',
      '/campagne?tipo=promo',
      `/campagne/${draft}/modifica`,
      `/campagne/${draft}/modifica?passo=2`,
      `/campagne/${draft}/modifica?passo=3`,
      `/campagne/${draft}/modifica?passo=4`,
      `/campagne/${draft}/modifica?passo=5`,
      '/liste',
      `/liste/${list}`,
      '/eventi',
      '/eventi/nuovo',
      `/eventi/${event}`,
      '/campagne/stile',
    ]) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      // The editor and the summary render the email in the dev server: the first visit compiles MJML.
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 })
      expect(await violations(page), path).toEqual([])
    }

    // The pages a person reaches from an email, without signing in.
    const bruno = await addContact(accountId, { firstName: 'Bruno' })
    const pending = await addPendingSubscription(accountId, list, bruno)
    const context = await browser.newContext()
    await context.addInitScript(t => window.localStorage.setItem('theme', t), theme)
    const visitor = await context.newPage()
    for (const path of [`/disiscrizione/${signToken({ m: message, p: 'u' })}`, `/conferma/${signToken({ m: `${pending.id}:${pending.nonce}`, p: 'k' })}`]) {
      await visitor.goto(path)
      await expect(visitor.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await violations(visitor), path.split('/')[1]).toEqual([])
    }
    await context.close()
  })

  test(`the automation pages have no accessibility violations, theme ${theme}`, async ({ page, loggedInOwner }) => {
    test.setTimeout(180_000)
    const { accountId, userId } = loggedInOwner
    await setModules(accountId, { campaigns: true })
    await setTheme(userId, theme)
    const anna = await addContact(accountId, { firstName: 'Anna' })
    const { id, emailId } = await addBirthdayAutomation(accountId)
    await addManualAutomation(accountId)
    for (const path of [
      '/automazioni',
      '/automazioni/nuova',
      `/automazioni/${id}`,
      `/automazioni/${id}/accendi`,
      `/automazioni/${id}/risultati`,
      `/automazioni/${id}/risultati?persone=entered`,
      `/automazioni/${id}/email/${emailId}`,
      `/contatti/${anna}`,
      '/contatti?q=anna',
    ]) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 })
      expect(await violations(page), path).toEqual([])
    }
  })

  test(`the contract pages have no accessibility violations, theme ${theme}`, async ({ page, loggedInOwner }) => {
    test.setTimeout(120_000)
    const { accountId, userId } = loggedInOwner
    await setModules(accountId, { sales: true, contracts: true })
    await setTheme(userId, theme)
    await addContact(accountId, { firstName: 'Anna' })

    await page.goto('/contratti/nuovo')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await violations(page), 'nuovo contratto').toEqual([])
    await page.getByLabel('Titolo').fill('Manutenzione caldaia')
    await page.getByLabel('Persona').fill('Ann')
    await page.getByRole('button', { name: /^Anna/ }).click()
    await page.getByRole('button', { name: 'Crea il contratto' }).click()
    await page.waitForURL(/\/contratti\/[0-9a-f-]{36}$/)
    const contract = new URL(page.url()).pathname

    const month = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 7)
    for (const path of ['/contratti', `/contratti?vista=calendario&mese=${month}`, contract, `${contract}/modifica`]) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await violations(page), path).toEqual([])
    }
    await page.goto(contract)
    await page.getByRole('button', { name: 'Disdici' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await violations(page), 'disdici').toEqual([])
  })

  test(`the SEO pages have no accessibility violations, theme ${theme}`, async ({ page, loggedInOwner }) => {
    test.setTimeout(120_000)
    const { accountId, userId } = loggedInOwner
    await setTheme(userId, theme)
    const [co] = await db()`insert into public.companies (account_id, name, website) values (${accountId}, 'Officina Melis', 'www.officina-melis.it') returning id`
    const [site] =
      await db()`insert into public.seo_sites (account_id, url, host, title, company_id, owner_user_id, last_score, last_scanned_at, next_scan_on)
      values (${accountId}, 'https://www.officina-melis.it', 'officina-melis.it', 'Officina Melis', ${co.id}, ${userId}, 62, now(), current_date + 30) returning id`
    const checks = [
      { id: 'https', cat: 'sicurezza', weight: 10, status: 'ok', earned: 10, data: {} },
      { id: 'indicizzazione', cat: 'google', weight: 8, status: 'ko', earned: 0, data: {} },
      { id: 'descrizione', cat: 'google', weight: 5, status: 'warn', earned: 2, data: { len: 20 } },
      { id: 'link_rotti', cat: 'google', weight: 5, status: 'ko', earned: 0, data: { n: 1, external: 0, list: [{ url: 'https://www.officina-melis.it/vecchia', from: '/', status: 404 }] } },
    ]
    for (const [score, days] of [
      [70, 31],
      [62, 0],
    ])
      await db()`insert into public.seo_scans (account_id, site_id, status, score, by_group, checks, pages, finished_at, started_at, comparison)
        values (${accountId}, ${site.id}, 'done', ${score}, ${db().json({ sicurezza: 100, telefono: 80, google: 40, velocita: 70, contatti: null })},
        ${db().json(checks)}, ${db().json([{ url: 'https://www.officina-melis.it/', status: 200, ms: 300 }])}, now() - ${`${days} days`}::interval, now() - ${`${days} days`}::interval,
        ${days === 0 ? db().json({ delta: -8, fixed: [], added: ['link_rotti'], worse: [] }) : null})`
    for (const path of ['/seo', `/seo/${site.id}`, `/aziende/${co.id}`]) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await violations(page), path).toEqual([])
    }
    await page.goto(`/seo/${site.id}`)
    await page.locator('section[aria-labelledby="seo-problems"] summary').first().click()
    await page.getByRole('button', { name: 'Manda al cliente' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await violations(page), 'manda al cliente').toEqual([])
  })

  test(`the social pages have no accessibility violations, theme ${theme}`, async ({ page, loggedInOwner }) => {
    test.setTimeout(120_000)
    const { accountId, userId } = loggedInOwner
    await setTheme(userId, theme)
    const [due] = await db()`insert into public.social_posts (account_id, title, channels, body, status, scheduled_at, owner_user_id, created_by)
      values (${accountId}, 'Saldi di febbraio', ${db().json(['facebook', 'instagram'])}, 'Saldi su tutto! #saldi', 'scheduled', now() - interval '1 hour', ${userId}, ${userId}) returning id`
    await db()`insert into public.social_posts (account_id, title, channels, body, status, scheduled_at, owner_user_id, created_by, published_at, stats)
      values (${accountId}, 'Nuovi arrivi', ${db().json(['linkedin'])}, 'Sono arrivati i nuovi modelli.', 'published', now() - interval '2 days', ${userId}, ${userId}, now() - interval '2 days', ${db().json({ reach: 300 })})`
    await db()`insert into public.social_posts (account_id, title, channels, body, status, created_by) values (${accountId}, 'Idea da finire', ${db().json(['tiktok'])}, '', 'draft', ${userId})`
    for (const path of [
      '/social',
      '/social?vista=settimana',
      '/social?vista=elenco',
      '/social/nuovo',
      `/social/${due.id}`,
      `/social/${due.id}/modifica`,
      '/social/da-pubblicare',
      '/impostazioni/social',
    ]) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await violations(page), path).toEqual([])
    }
    await page.goto('/social/da-pubblicare')
    await page.getByRole('button', { name: 'Segna pubblicato' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await violations(page), 'segna pubblicato').toEqual([])
  })

  test(`the Farsi trovare page has no accessibility violations, theme ${theme}`, async ({ page, loggedInOwner }) => {
    test.setTimeout(120_000)
    const { accountId, userId } = loggedInOwner
    await setTheme(userId, theme)
    await setModules(accountId, { growth: true })
    await db()`insert into public.market_studies (account_id, sector, area, area_level, status, counts)
      values (${accountId}, 'bnb', 'Vasto', 'comune', 'done', ${db().json({ total: 40, withSite: 22, socialOnly: 10, nothing: 8, sample: { analysed: 10, avgScore: 51, noHttps: 2, notMobile: 3 } })}),
        (${accountId}, 'bar', 'Abruzzo', 'regione', 'failed', null)`
    await page.goto('/farsi-trovare')
    await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await violations(page)).toEqual([])
  })

  test(`the sign-in page has no accessibility violations, theme ${theme}`, async ({ browser }) => {
    const context = await browser.newContext()
    await context.addInitScript(t => window.localStorage.setItem('theme', t), theme)
    const page = await context.newPage()
    await page.goto('/accedi')
    await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
    expect(await violations(page)).toEqual([])
    await context.close()
  })

  test(`the forms and landing pages have no accessibility violations, theme ${theme}`, async ({ page, browser, loggedInOwner }) => {
    test.setTimeout(120_000)
    const { userId } = loggedInOwner
    await setTheme(userId, theme)
    await page.goto('/contatti/moduli')
    await page.getByLabel('Nome del modulo').fill('Contatti dal sito')
    await page.getByLabel('Link alla tua informativa privacy (obbligatorio)').fill('https://pizzeria.example/privacy')
    await page.getByRole('button', { name: 'Crea modulo' }).click()
    await expect(page.getByRole('heading', { name: 'Contatti dal sito' })).toBeVisible()
    expect(await violations(page), 'moduli').toEqual([])

    await page.goto('/landing/nuova')
    expect(await violations(page), 'nuova landing').toEqual([])
    await page.getByLabel('Nome della pagina').fill('Promo')
    await page.getByRole('radio', { name: /conto alla rovescia/ }).check()
    await page.getByRole('button', { name: 'Crea la pagina' }).click()
    await page.waitForURL(/\/landing\/[0-9a-f-]{36}$/)
    const editor = page.url()
    await page.getByRole('list', { name: 'Sezioni della pagina' }).getByRole('button', { name: 'Titolo Promo', exact: true }).click()
    expect(await violations(page), 'editor').toEqual([])
    await page.getByRole('button', { name: 'Pubblica', exact: true }).click()
    await expect(page.getByText('Pagina pubblicata')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Pubblica le modifiche' })).toBeVisible()
    await page.getByText('Impostazioni della pagina').click()
    const url = (await page.locator('#lp-slug-help').textContent())!.replace(/ \(.*\)$/, '')

    for (const path of ['/landing', `${editor}/risultati`]) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await violations(page), path).toEqual([])
    }
    // The public page is always light, with the cookie banner open.
    const outside = await browser.newContext()
    const visitor = await outside.newPage()
    await visitor.goto(url)
    await expect(visitor.getByRole('button', { name: 'Va bene' })).toBeVisible()
    expect(await violations(visitor), 'pagina pubblica').toEqual([])
    await outside.close()
  })
}
