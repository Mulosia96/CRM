import type { Browser, Page } from '@playwright/test'
import { expect, login, test } from './fixtures'
import {
  addContactWithEmail,
  addEvent,
  addList,
  addMembership,
  addMemberWithCustomRole,
  addStaticSegment,
  createUser,
  grantEmailConsent,
  setEmailWebsite,
  setModules,
  subscribe,
} from './seed'

const MAILPIT = 'http://127.0.0.1:54324'

/** The links of the newest email sent to `to` in Mailpit, waiting for it to arrive. */
async function linksOfEmailTo(to: string, timeout = 60_000): Promise<string[]> {
  const until = Date.now() + timeout
  while (Date.now() < until) {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`).then(r => r.json())
    const id = search.messages?.[0]?.ID
    if (id) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${id}`).then(r => r.json())
      return [...(message.HTML ?? '').matchAll(/href="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'))
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error(`no email for ${to}`)
}

async function emailsTo(to: string): Promise<number> {
  const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`).then(x => x.json())
  return (r.messages ?? []).length
}

/** A person with consent and an email unique to this run. */
async function reachable(accountId: string, name: string, run: number) {
  const email = `${name.toLowerCase()}-${run}@example.com`
  const id = await addContactWithEmail(accountId, name, email)
  await grantEmailConsent(accountId, id)
  return { id, email }
}

async function signedIn(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await login(page, email)
  return page
}

/** Through the 5 steps to the final check: a list, a template (or the blank page), a subject, as soon as it is sent. */
async function draftToSummary(page: Page, template: RegExp | string, subject: string, list: string) {
  await page.goto('/campagne/nuova')
  await page.getByRole('button', { name: 'Avanti: A chi' }).click()
  await page
    .getByRole('group', { name: 'Chi la riceve' })
    .getByRole('checkbox', { name: new RegExp(`^${list}`) })
    .check({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Avanti: Contenuto' }).click()
  await page.getByRole('button', { name: template }).click({ timeout: 30_000 })
  await page.getByLabel('Oggetto').fill(subject)
  await page.getByRole('button', { name: 'Avanti: Quando' }).click()
  await expect(page.getByRole('radio', { name: /^Appena la invii/ })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Avanti: Controllo e invio' }).click()
  // The first visit compiles the page in the dev server (MJML included).
  await expect(page.getByText(/^Parte a /)).toBeVisible({ timeout: 30_000 })
}

test.describe('tappa 4: email, liste, eventi', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name === 'mobile' && !info.title.startsWith('7.'), 'email paths run once, on the computer')
  })

  test('1. marketing makes a list from a segment, sends a "Promozione", the click is counted', async ({ browser, loggedInOwner }) => {
    test.setTimeout(150_000)
    const { accountId } = loggedInOwner
    await setModules(accountId, { campaigns: true })
    await setEmailWebsite(accountId, 'https://pizzeria.example.it/menu')
    const run = Date.now()
    const anna = await reachable(accountId, 'Anna', run)
    const bruno = await reachable(accountId, 'Bruno', run)
    await addStaticSegment(accountId, 'Clienti VIP', [anna.id, bruno.id])
    const user = await createUser()
    await addMembership(accountId, user.userId, 'marketing')
    const page = await signedIn(browser, user.email)

    await page.goto('/liste')
    await page.getByRole('button', { name: 'Nuova lista' }).click()
    await page.getByLabel('Nome della lista').fill('VIP via email')
    await page.getByLabel('Parti da un segmento (facoltativo)').selectOption({ label: 'Clienti VIP' })
    await page.getByRole('button', { name: 'Crea la lista' }).click()
    await expect(page.getByRole('heading', { name: 'VIP via email' })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Iscritti' })).toContainText('2')

    await draftToSummary(page, /^Promozione · Negozio/, `Sconti di novembre ${run}`, 'VIP via email')
    await expect(page.getByText('Parte a 2 persone')).toBeVisible()
    await page.getByRole('button', { name: 'Invia adesso' }).click()
    await page.waitForURL(/\/campagne\/[0-9a-f-]{36}$/)

    const tracked = (await linksOfEmailTo(anna.email)).find(h => h.includes('/e/c/'))
    expect(tracked).toBeTruthy()
    const r = await fetch(tracked!, { redirect: 'manual' })
    expect(r.status).toBe(302)
    expect(r.headers.get('location')).toBe('https://pizzeria.example.it/menu')

    const clicks = page.getByRole('region', { name: 'Risultati della campagna' }).getByRole('group', { name: 'Clic' })
    await expect.poll(async () => (await page.reload(), await clicks.textContent()), { timeout: 30_000 }).toMatch(/^Clic1 ·/)
  })

  test('2. a role without "send" prepares the draft, the owner sends it', async ({ page, browser, loggedInOwner }) => {
    test.setTimeout(120_000)
    const { accountId } = loggedInOwner
    await setModules(accountId, { campaigns: true })
    const run = Date.now()
    const anna = await reachable(accountId, 'Anna', run)
    const list = await addList(accountId, 'Newsletter')
    await subscribe(accountId, list, anna.id)
    const user = await createUser()
    await addMemberWithCustomRole(accountId, user.userId, 'Vetrinista', {
      contacts: ['view'],
      lists: ['view'],
      campaigns: ['view', 'edit'],
    })
    const helper = await signedIn(browser, user.email)

    await draftToSummary(helper, 'Pagina bianca', `Bozza da approvare ${run}`, 'Newsletter')
    await expect(helper.getByText('La bozza è pronta. La invia chi ha il permesso di inviare le campagne.')).toBeVisible()
    await expect(helper.getByRole('button', { name: 'Invia adesso' })).toHaveCount(0)

    await page.goto(helper.url())
    await page.getByRole('button', { name: 'Invia adesso' }).click()
    await page.waitForURL(/\/campagne\/[0-9a-f-]{36}$/)
    await expect.poll(() => emailsTo(anna.email), { timeout: 40_000 }).toBe(1)
  })

  test('3. a person unsubscribes from the link in the email and does not get the next campaign', async ({ page, browser, loggedInOwner }) => {
    test.setTimeout(150_000)
    const { accountId } = loggedInOwner
    await setModules(accountId, { campaigns: true })
    const run = Date.now()
    const anna = await reachable(accountId, 'Anna', run)
    const list = await addList(accountId, 'Newsletter')
    await subscribe(accountId, list, anna.id)

    await draftToSummary(page, /^Newsletter · Negozio/, `Prima newsletter ${run}`, 'Newsletter')
    await page.getByRole('button', { name: 'Invia adesso' }).click()
    const unsubscribe = (await linksOfEmailTo(anna.email)).find(h => h.includes('/disiscrizione/'))
    expect(unsubscribe).toBeTruthy()

    const visitor = await (await browser.newContext()).newPage()
    await visitor.goto(unsubscribe!)
    await visitor.getByRole('checkbox', { name: 'Newsletter' }).uncheck()
    await visitor.getByRole('button', { name: 'Salva le mie scelte' }).click()
    await expect(visitor.getByRole('status')).toHaveText('Fatto: non riceverai più queste email.')

    await draftToSummary(page, /^Newsletter · Negozio/, `Seconda newsletter ${run}`, 'Newsletter')
    await expect(page.getByText('1 esclusa: si è disiscritta dalla lista')).toBeVisible()
  })

  test('4. the site form subscribes to a list: confirmed from the email, the person then gets the campaign', async ({ page, browser, loggedInOwner }) => {
    test.setTimeout(150_000)
    const { accountId } = loggedInOwner
    await setModules(accountId, { campaigns: true })
    await addList(accountId, 'Newsletter')
    await page.goto('/contatti/moduli')
    await page.getByLabel('Nome del modulo').fill('Iscriviti')
    await page.getByLabel('Link alla tua informativa privacy (obbligatorio)').fill('https://pizzeria.example/privacy')
    await page.getByLabel('Iscrivi alla lista').selectOption({ label: 'Newsletter' })
    await page.getByRole('button', { name: 'Crea modulo' }).click()
    const snippet = await page.locator('code', { hasText: 'data-crm-form' }).first().textContent()

    const email = `giada-${Date.now()}@example.com`
    const visitor = await (await browser.newContext()).newPage()
    await visitor.setContent(`<!doctype html><html><head><title>Pizzeria</title></head><body>${snippet}</body></html>`)
    await visitor.getByRole('textbox', { name: 'Email', exact: true }).fill(email)
    await visitor.getByRole('checkbox').check()
    // A person takes more than 2 seconds: faster is treated as a robot by the anti-spam.
    await visitor.waitForTimeout(2100)
    await visitor.getByRole('button', { name: 'Invia' }).click()
    await expect(visitor.getByText('Grazie!')).toBeVisible()
    const confirm = (await linksOfEmailTo(email)).find(h => h.includes('/conferma/'))
    await visitor.goto(confirm!)
    await visitor.getByRole('button', { name: 'Conferma l’iscrizione' }).click()
    await expect(visitor.getByRole('heading', { name: 'Iscrizione confermata a Newsletter' })).toBeVisible()

    await draftToSummary(page, /^Newsletter · Negozio/, `Benvenuta tra noi ${Date.now()}`, 'Newsletter')
    await expect(page.getByText('Parte a 1 persona')).toBeVisible()
    await page.getByRole('button', { name: 'Invia adesso' }).click()
    await expect.poll(() => emailsTo(email), { timeout: 40_000 }).toBe(2)
  })

  test('5. the till does not see the emails and is refused at /campagne', async ({ browser, loggedInOwner }) => {
    await setModules(loggedInOwner.accountId, { campaigns: true, events: true })
    const user = await createUser()
    await addMembership(loggedInOwner.accountId, user.userId, 'cassa')
    const page = await signedIn(browser, user.email)
    const menu = page.getByRole('navigation', { name: 'Menu principale' })
    await expect(menu.getByRole('link', { name: 'Contatti' })).toBeVisible()
    for (const name of ['Email e campagne', 'Mailing list', 'Eventi']) await expect(menu.getByRole('link', { name })).toHaveCount(0)
    await page.goto('/campagne')
    await expect(page.getByRole('heading', { name: 'Non hai accesso' })).toBeVisible()
  })

  test('6. a campaign scheduled in 2 minutes leaves by itself', async ({ page, loggedInOwner }) => {
    test.setTimeout(300_000)
    const { accountId } = loggedInOwner
    await setModules(accountId, { campaigns: true })
    const run = Date.now()
    const anna = await reachable(accountId, 'Anna', run)
    const list = await addList(accountId, 'Newsletter')
    await subscribe(accountId, list, anna.id)

    await draftToSummary(page, 'Pagina bianca', `Programmata ${run}`, 'Newsletter')
    // Two minutes from now, in Italian time, as the field of the page wants it.
    const at = new Date(Date.now() + 2 * 60_000)
    const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .format(at)
      .replace(' ', 'T')
    // Step 4 holds the time; the final check schedules it.
    await page.getByRole('link', { name: /Quando/ }).click()
    await page.getByRole('radio', { name: /^Un giorno e un’ora/ }).check({ timeout: 30_000 })
    await page.getByLabel('Giorno e ora (ora italiana)').fill(local)
    await page.getByRole('button', { name: 'Avanti: Controllo e invio' }).click()
    await page.getByRole('button', { name: /^Programma: parte / }).click({ timeout: 30_000 })
    await page.waitForURL(/\/campagne\/[0-9a-f-]{36}$/)
    await expect(page.getByRole('status').first()).toContainText('Programmata per')

    await expect
      .poll(async () => (await page.reload(), await page.getByText('Inviata', { exact: true }).count()), { timeout: 200_000, intervals: [10_000] })
      .toBeGreaterThan(0)
    await expect.poll(() => emailsTo(anna.email), { timeout: 30_000 }).toBe(1)
  })

  test('7. at the stand, on the phone: a person added, marked present, counted', async ({ page, loggedInOwner }, info) => {
    test.skip(info.project.name !== 'mobile', 'the stand is on the phone')
    await setModules(loggedInOwner.accountId, { campaigns: true, events: true })
    const id = await addEvent(loggedInOwner.accountId, 'Fiera di Cagliari')
    await page.goto(`/eventi/${id}`)
    const add = page.getByRole('form', { name: 'Aggiungi persona' })
    await add.getByLabel('Nome e cognome').fill('Paolo Sanna')
    await add.getByLabel('Telefono').fill('347 111 2233')
    await add.getByRole('button', { name: 'Aggiungi persona' }).click()
    await expect(add.getByRole('status')).toHaveText('Paolo Sanna è tra gli iscritti.')
    await page.getByRole('group', { name: 'Stato di Paolo Sanna' }).getByRole('button', { name: 'Presente' }).click()
    await expect(page.getByRole('group', { name: 'Presenti' })).toContainText('1')
    await expect(page.getByRole('group', { name: 'Iscritti' })).toContainText('1')
  })
})
