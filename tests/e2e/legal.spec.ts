import { expect, test } from './fixtures'
import { addMembership, createUser, db, TEST_PASSWORD } from './seed'

test('the legal pages open without signing in and link to each other', async ({ page }) => {
  await page.goto('/condizioni')
  await expect(page.getByRole('heading', { level: 1, name: /Condizioni del servizio/ })).toBeVisible()
  await page.getByRole('navigation', { name: 'Documenti' }).getByRole('link', { name: 'Accordo per il trattamento dei dati' }).click()
  await page.waitForURL('**/accordo-dati')
  await expect(page.getByRole('heading', { level: 1, name: /art\. 28/ })).toBeVisible()
  await page.goto('/accedi')
  await expect(page.getByRole('navigation', { name: 'Documenti legali' }).getByRole('link', { name: 'Informativa privacy' })).toBeVisible()
})

test('an owner who has not accepted the terms accepts them before entering', async ({ page }) => {
  const owner = await createUser()
  const [acc] =
    await db()`insert into public.accounts (name, modules) values ('Ferramenta Pinna', ${db().json({ loyalty: false, orders: true, sales: true, campaigns: true, events: false })}) returning id`
  await addMembership(acc.id, owner.userId, 'titolare')
  await page.goto('/accedi')
  await page.getByLabel('Email').first().fill(owner.email)
  await page.getByLabel('Password').fill(TEST_PASSWORD)
  await page.getByRole('button', { name: 'Entra', exact: true }).click()
  await page.waitForURL('**/accetta')
  await expect(page.getByRole('link', { name: 'Condizioni del servizio' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Accetto e continuo' })).toBeDisabled()
  await page.getByLabel(/Ho letto e accetto/).check()
  await page.getByRole('button', { name: 'Accetto e continuo' }).click()
  await page.waitForURL('**/inizio')
  await page.goto('/contatti')
  await expect(page).toHaveURL(/\/contatti$/)
  const rows = await db()`select document, version from public.legal_acceptances where account_id = ${acc.id} order by document`
  expect(rows.map(r => `${r.document}:${r.version}`)).toEqual(['dpa:1', 'terms:1'])
})
