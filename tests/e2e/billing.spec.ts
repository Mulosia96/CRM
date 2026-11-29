import { expect, test } from './fixtures'
import { addMembership, createUser, db } from './seed'
import { login } from './fixtures'

test('the owner picks Pro yearly, pays with the fake payment and then cancels from the fake portal', async ({ page, loggedInOwner }) => {
  await page.goto('/impostazioni')
  await page.getByRole('link', { name: /Abbonamento/ }).click()
  await page.waitForURL('**/impostazioni/abbonamento')
  await expect(page.getByText(/Prova gratuita: mancano \d+ giorni/)).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Utenti' })).toBeVisible()
  await page.getByRole('radio', { name: /Annuale/ }).click()
  await page.getByRole('button', { name: 'Scegli Pro' }).click()
  await page.waitForURL('**/prova-pagamento?**')
  await page.getByLabel('PayPal').check()
  await page.getByRole('button', { name: 'Paga (prova)' }).click()
  await page.waitForURL('**/impostazioni/abbonamento?esito=pagato')
  await expect(page.getByRole('status')).toHaveText(/Grazie, il piano Pro è attivo/)
  await expect(page.getByText('Pro, annuale', { exact: true })).toBeVisible()
  const [s] = await db()`select plan_key, period, status from public.subscriptions where account_id = ${loggedInOwner.accountId}`
  expect(s).toMatchObject({ plan_key: 'pro', period: 'year', status: 'active' })

  await page.getByRole('button', { name: 'Gestisci pagamento e ricevute' }).click()
  await page.waitForURL('**/prova-portale')
  await page.getByRole('button', { name: 'Disdici a fine periodo' }).click()
  await expect(page.getByRole('status')).toHaveText(/Disdetta registrata/)
  await page.goto('/impostazioni/abbonamento')
  await expect(page.getByText(/Abbonamento disdetto: resta attivo fino al/)).toBeVisible()
})

test('a collaborator does not see the plan', async ({ page, loggedInOwner }) => {
  const other = await createUser()
  await addMembership(loggedInOwner.accountId, other.userId, 'collaboratore')
  await page.context().clearCookies()
  await login(page, other.email)
  await page.goto('/impostazioni')
  await expect(page.getByRole('link', { name: /Abbonamento/ })).toHaveCount(0)
  await page.goto('/impostazioni/abbonamento')
  await expect(page.getByText('Il piano lo gestisce il titolare dell’attività.')).toBeVisible()
})

test('after the trial the CRM is read-only: the band says so and the buttons that write are gone', async ({ page, loggedInOwner }) => {
  await db()`update public.subscriptions set status = 'read_only', trial_ends_at = now() - interval '1 day' where account_id = ${loggedInOwner.accountId}`
  await page.goto('/contatti')
  const band = page.getByRole('region', { name: 'Avviso sull’abbonamento' })
  await expect(band).toContainText('sola lettura')
  await expect(page.getByRole('link', { name: 'Nuovo', exact: true })).toHaveCount(0)
  await band.getByRole('link', { name: 'Apri l’abbonamento' }).click()
  await page.waitForURL('**/impostazioni/abbonamento')
  await expect(page.getByRole('button', { name: 'Scegli Base' })).toBeEnabled()
})

test('what a site sent while the CRM was full waits in Siti collegati and comes in with "Importa ora"', async ({ page, loggedInOwner }) => {
  await db()`insert into public.held_site_requests (account_id, kind, body, reason) values (${loggedInOwner.accountId}, 'contact', ${db().json({ name: 'Carla Pinna', email: 'carla@example.com' })}, 'limit')`
  await page.goto('/impostazioni/siti')
  await expect(page.getByRole('heading', { name: 'Dati messi da parte (1)' })).toBeVisible()
  await expect(page.getByText('Contatto: Carla Pinna, carla@example.com')).toBeVisible()
  await page.getByRole('button', { name: 'Importa ora' }).click()
  await expect(page.getByRole('status')).toHaveText(/Importati 1/)
  const rows = await db()`select email from public.contacts where account_id = ${loggedInOwner.accountId}`
  expect(rows.map(r => r.email)).toEqual(['carla@example.com'])
})
