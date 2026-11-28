import { expect, test } from './fixtures'
import { addList, setModules } from './seed'

test('the welcome from its template: the schema shows its steps, a step is added and saved, an email opens in the editor', async ({
  page,
  loggedInOwner,
}, info) => {
  test.skip(info.project.name === 'mobile', 'the schema is changed on a computer')
  test.setTimeout(90_000)
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  await addList(accountId, 'Newsletter')

  await page.goto('/automazioni/nuova')
  await page.getByRole('button', { name: /^Benvenuto in tre email/ }).click()
  await page.getByRole('button', { name: 'Crea' }).click()
  await expect(page.getByRole('heading', { name: 'I passi' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: /^Manda l’email/ })).toHaveCount(3)

  // A wait at the end, of two days.
  await page.getByRole('button', { name: 'Aggiungi un passo qui' }).last().click()
  await page.getByRole('button', { name: 'Aspetta', exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Giorni' }).fill('2')
  await expect(page.getByText('Ci sono modifiche non salvate')).toBeVisible()
  await page.getByRole('button', { name: 'Salva le modifiche' }).click()
  await expect(page.getByText('Modifiche salvate.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Aspetta 2 giorni', exact: true })).toBeVisible()

  // The first email opens in the block editor.
  await page
    .getByRole('button', { name: /^Manda l’email/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Scrivi l’email' }).click()
  await expect(page.getByRole('button', { name: 'Salva l’email' })).toBeVisible({ timeout: 30_000 })
})

test('on a phone the schema is only shown', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone only')
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  await page.goto('/automazioni/nuova')
  await page.getByRole('button', { name: /^Auguri di compleanno/ }).click()
  await expect(page.getByText('Sul telefono lo schema si può solo guardare: per cambiarlo usa un computer.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Salva le modifiche' })).toBeHidden()
})

test('switch on from the summary, then pause and switch off', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'checked on the computer')
  test.setTimeout(90_000)
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  await page.goto('/automazioni/nuova')
  await page.getByRole('button', { name: /^Auguri di compleanno/ }).click()
  await page.getByRole('button', { name: 'Accendi', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Prima di accenderla' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Oggi entrerebbero 0 persone.')).toBeVisible()
  await page.getByRole('button', { name: 'Accendi l’automazione' }).click()
  await page.getByRole('button', { name: 'Metti in pausa' }).click()
  await page.getByRole('button', { name: 'Riprendi' }).click()
  await page.getByRole('button', { name: 'Spegni' }).click()
  await expect(page.getByText('Ora non c’è nessuno dentro.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Sì, spegni' }).click()
  await expect(page.getByRole('button', { name: 'Riaccendi' })).toBeVisible()
  await page.getByRole('link', { name: 'Risultati' }).click()
  await expect(page.getByRole('heading', { name: 'Le persone' })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('link', { name: /Entrate/ }).click()
  await expect(page.getByText('Nessuno qui.')).toBeVisible()
})
