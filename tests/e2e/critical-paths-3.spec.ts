import { expect, login, test } from './fixtures'
import { addContact, addMembership, createUser, setModules, type Preset } from './seed'

/** A person with the given role in the owner's business, plus a contact to look at. */
async function member(accountId: string, preset: Preset) {
  const user = await createUser()
  await addMembership(accountId, user.userId, preset)
  return user
}

test('1. a new user finds the dashboard in dark, switches to light, and finds light again in another browser', async ({
  page,
  browser,
  loggedInOwner,
}, info) => {
  test.skip(info.project.name === 'mobile', 'the theme on the phone is covered by theme.spec')
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)
  await expect(page.getByRole('heading', { name: 'Da fare oggi' }).or(page.getByRole('heading', { name: /Iniziamo/ }))).toBeVisible()
  await page.getByRole('group', { name: 'Tema' }).getByRole('button', { name: 'Chiaro' }).click()
  await expect(page.locator('html')).toHaveClass(/\blight\b/)
  await page.getByRole('button', { name: 'Menu utente' }).click()
  await page.getByRole('menuitem', { name: 'Esci' }).click()
  await page.waitForURL('**/accedi')

  const other = await browser.newContext()
  const p2 = await other.newPage()
  await login(p2, loggedInOwner.email)
  await expect(p2.locator('html')).toHaveClass(/\blight\b/)
  await other.close()
})

test('2. the owner creates a role, adds a person and changes their role; the menu follows at once', async ({ page, browser, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'the role grid is used on a computer')
  await setModules(loggedInOwner.accountId, { orders: true })
  const person = await createUser()

  await page.goto('/impostazioni/ruoli')
  await page.getByRole('button', { name: 'Nuovo ruolo' }).click()
  await page.getByLabel('Nome del ruolo').fill('Magazzino')
  await page.getByRole('checkbox', { name: 'Ordini: Creare e modificare' }).check()
  await page.getByRole('button', { name: 'Salva il ruolo' }).click()
  await expect(page.getByText('Ruolo salvato')).toBeVisible()

  await page.goto('/impostazioni/utenti')
  await page.getByLabel('Email').fill(person.email)
  await page.getByLabel('Ruolo', { exact: true }).selectOption({ label: 'Collaboratore' })
  await page.getByRole('button', { name: 'Invita' }).click()
  await expect(page.getByLabel(`Ruolo di ${person.email}`)).toBeVisible()

  const other = await browser.newContext()
  const p2 = await other.newPage()
  await login(p2, person.email)
  const menu = p2.getByRole('navigation', { name: 'Menu principale' })
  await expect(menu.getByRole('link', { name: 'Contatti' })).toBeVisible()

  await page.getByLabel(`Ruolo di ${person.email}`).selectOption({ label: 'Magazzino' })
  await expect(page.getByText('Ruolo aggiornato')).toBeVisible()
  await p2.reload()
  await expect(menu.getByRole('link', { name: 'Ordini' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Contatti' })).toHaveCount(0)
  await other.close()
})

test('3. the cash desk role uses the cash desk and cannot open the segments', async ({ browser, loggedInOwner }) => {
  await setModules(loggedInOwner.accountId, { loyalty: true, orders: true })
  const cassa = await member(loggedInOwner.accountId, 'cassa')
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } })
  const page = await context.newPage()
  await login(page, cassa.email)
  await page.goto('/fedelta/cassa')
  await page.getByRole('button', { name: 'Nuovo cliente' }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Giulia')
  await page.getByLabel('Telefono').fill('333 444 5555')
  await page.getByRole('checkbox', { name: /Acconsente alla raccolta punti/ }).check()
  await page.getByRole('button', { name: 'Crea e iscrivi' }).click()
  await expect(page.getByRole('heading', { name: 'Giulia' })).toBeVisible()
  await page.getByLabel('Importo speso').fill('20')
  await page.getByRole('button', { name: 'Registra acquisto' }).click()
  await expect(page.getByText('+20 punti')).toBeVisible()

  await page.goto('/segmenti')
  await expect(page.getByRole('heading', { name: 'Non hai accesso' })).toBeVisible()
  await context.close()
})

test('4. marketing exports the contacts and sees no orders or loyalty on a person', async ({ page, loggedInOwner }, info) => {
  await setModules(loggedInOwner.accountId, { loyalty: true, orders: true })
  const anna = await addContact(loggedInOwner.accountId, { firstName: 'Anna' })
  const marketing = await member(loggedInOwner.accountId, 'marketing')
  await page.context().clearCookies()
  await login(page, marketing.email)

  await page.goto('/contatti')
  await page.getByRole('button', { name: 'Esporta' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'CSV' }).click()
  expect((await download).suggestedFilename()).toMatch(/^contatti-\d{4}-\d{2}-\d{2}\.csv$/)

  await page.goto(`/contatti/${anna}`)
  if (info.project.name === 'mobile') await page.getByRole('tab', { name: 'Collegamenti' }).click()
  await expect(page.getByRole('heading', { name: 'Anna' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Fedeltà' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /^Ordini/ })).toHaveCount(0)
})

test('5. read only opens a person and finds nothing that changes it', async ({ page, loggedInOwner }, info) => {
  await setModules(loggedInOwner.accountId, { loyalty: true, orders: true })
  const anna = await addContact(loggedInOwner.accountId, { firstName: 'Anna', phone: '+393451234567' })
  const reader = await member(loggedInOwner.accountId, 'sola_lettura')
  await page.context().clearCookies()
  await login(page, reader.email)

  await page.goto(`/contatti/${anna}`)
  await expect(page.getByRole('heading', { name: 'Anna' })).toBeVisible()
  await expect(page.getByLabel('Nome', { exact: true })).toBeDisabled()
  const changes = /^(Salva|Sposta nel cestino|Aggiungi nota|Nuovo ordine|Unisci|Collega|Salva compleanno|Correggi punti|Iscrivi alla raccolta punti)/
  await expect(page.getByRole('button', { name: changes })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Nuovo ordine' })).toHaveCount(0)
  for (const tab of info.project.name === 'mobile' ? ['Cronologia', 'Collegamenti'] : []) {
    await page.getByRole('tab', { name: tab }).click()
    await expect(page.getByRole('button', { name: changes })).toHaveCount(0)
  }
})

test('6. the manager creates a site key, but roles and permissions are not for them', async ({ page, loggedInOwner }) => {
  const manager = await member(loggedInOwner.accountId, 'responsabile')
  await page.context().clearCookies()
  await login(page, manager.email)
  await page.goto('/impostazioni/siti')
  await page.getByLabel('Nome della chiave').fill('Sito pizzeria')
  await page.getByRole('button', { name: 'Nuova chiave' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Ecco la nuova chiave' }).locator('code')).toContainText('crm_site_')
  await page.goto('/impostazioni/ruoli')
  await expect(page.getByRole('heading', { name: 'Non hai accesso' })).toBeVisible()
})

test('7. a collaborator deletes one contact, but not two at once', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'selecting rows is a computer task')
  const anna = await addContact(loggedInOwner.accountId, { firstName: 'Anna' })
  await addContact(loggedInOwner.accountId, { firstName: 'Bruno' })
  const collaborator = await member(loggedInOwner.accountId, 'collaboratore')
  await page.context().clearCookies()
  await login(page, collaborator.email)

  await page.goto('/contatti')
  await page.waitForLoadState('networkidle') // the checkboxes answer only once the page is interactive
  const rows = page.getByRole('checkbox', { name: 'Seleziona riga' })
  await rows.nth(0).check()
  await rows.nth(1).check()
  await expect(page.getByText('2 selezionati')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Elimina', exact: true })).toBeDisabled()

  await page.goto(`/contatti/${anna}`)
  page.once('dialog', d => void d.accept())
  await page.getByRole('button', { name: 'Sposta nel cestino' }).click()
  await page.waitForURL('**/contatti')
  await expect(page.getByRole('link', { name: 'Anna' })).toHaveCount(0)
})
