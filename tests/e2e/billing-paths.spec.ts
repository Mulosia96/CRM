import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { expect, login, test } from './fixtures'
import { createAccount, createUser, db, TEST_PASSWORD } from './seed'

// The complete paths of plan tappa 8 (Task 14, Step 2), with the fake payment.

const MAILPIT = 'http://127.0.0.1:54324'

async function linkFromEmail(to: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`).then(r => r.json())
    const id = search.messages?.[0]?.ID
    if (id) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${id}`).then(r => r.json())
      const href = /href="([^"]+)"/.exec(message.HTML ?? '')?.[1]
      if (href) return href.replace(/&amp;/g, '&')
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error(`no email for ${to}`)
}

for (const [method, label] of [
  ['card', 'Carta'],
  ['paypal', 'PayPal'],
  ['sepa', 'Addebito sul conto (SEPA)'],
] as const) {
  test(`1. in the Pro trial the owner picks Base monthly and pays by ${method}`, async ({ page, loggedInOwner }) => {
    await page.goto('/impostazioni/abbonamento')
    await expect(page.getByText(/Prova gratuita: mancano \d+ giorni/).first()).toBeVisible()
    await page.getByRole('radio', { name: /Mensile/ }).click()
    await page.getByRole('button', { name: 'Scegli Base' }).click()
    await page.waitForURL('**/prova-pagamento?**')
    await page.getByLabel(label).check()
    await page.getByRole('button', { name: 'Paga (prova)' }).click()
    await page.waitForURL('**/impostazioni/abbonamento?esito=pagato')
    await expect(page.getByText('Base, mensile', { exact: true })).toBeVisible()
    const [s] = await db()`select plan_key, period, status from public.subscriptions where account_id = ${loggedInOwner.accountId}`
    expect(s).toMatchObject({ plan_key: 'base', period: 'month', status: 'active' })
    if (method === 'sepa') {
      await expect(page.getByText(/L’addebito sul conto è in corso/)).toBeVisible()
      await page.getByRole('button', { name: 'Gestisci pagamento e ricevute' }).click()
      await page.waitForURL('**/prova-portale')
      await page.getByRole('button', { name: 'Conferma l’addebito' }).click()
      await expect(page.getByRole('status')).toHaveText('Addebito confermato dalla banca')
      await page.goto('/impostazioni/abbonamento')
      await expect(page.getByText(/L’addebito sul conto è in corso/)).toHaveCount(0)
    }
  })
}

test('2. the trial ends without a plan: read-only, the export still works, no buttons that write', async ({ page, loggedInOwner }) => {
  await db()`update public.subscriptions set trial_ends_at = now() - interval '1 minute' where account_id = ${loggedInOwner.accountId}`
  await page.goto('/contatti')
  await expect(page.getByRole('region', { name: 'Avviso sull’abbonamento' })).toContainText('sola lettura')
  await expect(page.getByRole('link', { name: 'Nuovo', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Importa', exact: true })).toHaveCount(0)
  await page.goto('/impostazioni/esporta')
  const download = page.waitForEvent('download')
  await page
    .getByRole('button', { name: /Scarica/ })
    .first()
    .click()
  expect((await download).suggestedFilename()).toMatch(/\.zip$/)
})

test('3. on Base an import over 5.000 contacts stops before it starts and says so', async ({ page, loggedInOwner }) => {
  await db()`update public.subscriptions set plan_key = 'base', status = 'active', period = 'month' where account_id = ${loggedInOwner.accountId}`
  await db()`
    insert into public.contacts (account_id, first_name, email)
    select ${loggedInOwner.accountId}, 'Cliente ' || g, 'cliente' || g || '@example.com' from generate_series(1, 4999) g`
  await page.goto('/importa')
  await page.getByLabel(/File CSV o Excel/).setInputFiles(path.join(process.cwd(), 'tests', 'fixtures', 'excel-it-1252.csv'))
  await page.getByRole('button', { name: 'Avanti' }).click()
  await page.getByRole('button', { name: 'Controlla i dati' }).click()
  await expect(page.getByText('Con il tuo piano puoi importare ancora 1 contatti.')).toBeVisible()
  await page.getByRole('button', { name: /Importa \d+ righe/ }).click()
  await expect(page.getByText(/Puoi aggiungere ancora 1 contatti con il piano Base/)).toBeVisible()
  const [{ n }] = await db()`select count(*)::int as n from public.contacts where account_id = ${loggedInOwner.accountId}`
  expect(n).toBe(4999)
})

test('4. Simone creates an account for a client with 3 free months, the owner accepts the invitation', async ({ page, browser, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'one run is enough for the email flow')
  await db()`insert into public.platform_admins (user_id) values (${loggedInOwner.userId})`
  const email = `cliente-${randomUUID()}@test.local`
  await page.goto('/pannello/nuovo')
  await page.getByLabel('Nome dell’attività').fill('Bar Centrale')
  await page.getByLabel('Email del titolare').fill(email)
  await page.getByLabel('Mesi gratis').fill('3')
  await page.getByRole('button', { name: 'Crea e manda l’invito' }).click()
  await page.waitForURL('**/pannello/account/**')
  await expect(page.getByRole('heading', { level: 1, name: 'Bar Centrale' })).toBeVisible()

  const guest = await browser.newPage()
  await guest.goto(await linkFromEmail(email))
  await guest.waitForURL('**/password/nuova')
  await guest.getByLabel('Nuova password').fill(TEST_PASSWORD)
  await guest.getByRole('button', { name: 'Salva la password' }).click()
  await guest.waitForURL('**/accetta')
  await guest.getByLabel(/Ho letto e accetto/).check()
  await guest.getByRole('button', { name: 'Accetto e continuo' }).click()
  await guest.waitForURL('**/inizio')
  await expect(guest.getByText('Bar Centrale').first()).toBeVisible()
  await guest.goto('/impostazioni/abbonamento')
  await expect(guest.getByText(/Piano Base offerto fino al/)).toBeVisible()
  await guest.close()
})

test('5. the owner lets the support in, Simone enters and works, then the access expires', async ({ page, browser, loggedInOwner }) => {
  await page.goto('/impostazioni/utenti')
  await page.getByRole('button', { name: 'Dai accesso all’assistenza per 24 ore' }).click()
  await expect(page.getByRole('region', { name: 'Accesso dell’assistenza' })).toBeVisible()

  const simone = await createUser()
  await createAccount(simone.userId, 'Attività di Simone')
  await db()`insert into public.platform_admins (user_id) values (${simone.userId})`
  const context = await browser.newContext()
  const support = await context.newPage()
  await login(support, simone.email)
  await support.goto(`/pannello/account/${loggedInOwner.accountId}`)
  await support.getByRole('button', { name: 'Entra come assistenza' }).click()
  await support.waitForURL('**/inizio')
  await expect(support.getByRole('region', { name: 'Accesso dell’assistenza' })).toContainText('Stai lavorando come assistenza nel CRM di Pizzeria di prova')
  await support.goto('/contatti/nuovo')
  await expect(support.getByRole('heading', { level: 1 })).toBeVisible()

  await db()`update public.support_grants set expires_at = now() - interval '1 minute' where account_id = ${loggedInOwner.accountId}`
  await support.goto('/inizio')
  await expect(support.getByText('Stai lavorando come assistenza')).toHaveCount(0)
  await expect(support.getByText('Ecco com’è messo il CRM di Attività di Simone.')).toBeVisible()
  await context.close()
})
