import { expect, test } from './fixtures'
import { addContact, db, grantEmailConsent } from './seed'

// The complete paths of plan tappa 9 (Task 14), with the fake AI: nothing is paid and nothing leaves the computer.

const photo = { name: 'biglietto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]) }

test('1. a messy list becomes contacts through the import preview', async ({ page, loggedInOwner }) => {
  await page.goto('/contatti')
  await page.getByRole('button', { name: 'Assistente' }).click()
  await page.getByRole('link', { name: /Sistema un elenco/ }).click()
  await page.waitForURL('**/contatti/sistema')
  await page.getByLabel('L’elenco').fill('Mario Rossi 345 1234567 mario@example.com\nGiulia Bianchi, Milano')
  await page.getByRole('button', { name: 'Sistema l’elenco' }).click()
  await expect(page.getByRole('heading', { name: /Ho trovato \d+ person/ })).toBeVisible()
  await page.getByRole('button', { name: 'Continua con l’import' }).click()
  await page.waitForURL('**/importa?caricamento=*')
  await expect(page.getByText(/Ho trovato \d+ righe/)).toBeVisible()
  const [{ n }] = await db()`select count(*)::int as n from public.ai_usage where account_id = ${loggedInOwner.accountId} and status = 'done'`
  expect(n).toBe(1)
})

test('2. a business card becomes a person with a company', async ({ page, loggedInOwner }) => {
  await page.goto('/contatti/biglietto')
  await page.getByLabel('Foto del biglietto').setInputFiles(photo)
  await page.getByRole('button', { name: 'Leggi il biglietto' }).click()
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('Laura')
  await page.getByLabel('Cognome').fill('Bianchi Verdi')
  await page.getByRole('button', { name: 'Salva il contatto' }).click()
  await page.waitForURL(/\/contatti\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { level: 1, name: /Laura Bianchi Verdi/ })).toBeVisible()
  const [c] = await db()`select source from public.contacts where account_id = ${loggedInOwner.accountId}`
  expect(c.source).toBe('ai')
  const [{ n }] = await db()`select count(*)::int as n from public.companies where account_id = ${loggedInOwner.accountId} and name = 'Bianchi Arredamenti'`
  expect(n).toBe(1)
})

test('3. "Fatti aiutare" on chosen contacts: before and after, then save', async ({ page, loggedInOwner }) => {
  await addContact(loggedInOwner.accountId, { firstName: 'mario rossi', city: 'milano' })
  await page.goto('/contatti')
  await page.waitForLoadState('networkidle') // the checkboxes answer only once the page is interactive
  await page.getByRole('checkbox', { name: 'Seleziona riga' }).first().check()
  await page.getByRole('button', { name: 'Fatti aiutare' }).click()
  await page.getByRole('button', { name: 'Proponi le correzioni' }).click()
  await expect(page.getByRole('checkbox', { name: /Salva Provincia di/ })).toBeChecked()
  await page.getByRole('button', { name: /^Salva \d+ modific/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const [c] = await db()`select first_name, address from public.contacts where account_id = ${loggedInOwner.accountId}`
  expect(c.first_name).toBe('Mario Rossi')
  expect(c.address).toMatchObject({ city: 'Milano', province: 'MI' })
})

test('4. duplicates: the AI says which are the same person, the merge is one group at a time', async ({ page, loggedInOwner }) => {
  await addContact(loggedInOwner.accountId, { firstName: 'Paolo', phone: '+393451112222' })
  await addContact(loggedInOwner.accountId, { firstName: 'Paolino', phone: '+393451112222' })
  await page.goto('/contatti/doppioni')
  await page.getByRole('button', { name: 'Cerca i doppioni' }).click()
  await expect(page.getByRole('heading', { name: '1 gruppo sembra la stessa persona' })).toBeVisible()
  page.once('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Unisci' }).click()
  await expect(page.getByRole('heading', { name: 'Nessun altro doppione da controllare' })).toBeVisible()
  const [{ n }] = await db()`select count(*)::int as n from public.contacts where account_id = ${loggedInOwner.accountId} and deleted_at is null`
  expect(n).toBe(1)
})

test('5. proposed groups become segments', async ({ page, loggedInOwner }) => {
  const anna = await addContact(loggedInOwner.accountId, { firstName: 'Anna' })
  await grantEmailConsent(loggedInOwner.accountId, anna)
  await page.goto('/segmenti')
  await page.getByRole('button', { name: 'Proponi dei gruppi' }).click()
  await page.waitForURL('**/segmenti/proposte')
  await page.getByRole('button', { name: 'Proponi dei gruppi' }).click()
  await expect(page.getByText('Con il consenso alle email')).toBeVisible()
  await page.getByRole('button', { name: 'Salva 1 segmento' }).click()
  await page.waitForURL('**/segmenti')
  await expect(page.getByRole('link', { name: 'Con il consenso alle email' })).toBeVisible()
})

test('6. the help answers from the guide; a serious case opens the request to the support', async ({ page, loggedInOwner: _ }) => {
  await page.goto('/contatti')
  await page.getByRole('button', { name: 'Aiuto' }).click()
  await page.getByRole('menuitem', { name: 'Chiedi all’aiuto' }).click()
  await page.waitForURL('**/aiuto?da=*')
  await page.getByLabel('La tua domanda').fill('come esporto i contatti?')
  await page.getByRole('button', { name: 'Chiedi' }).click()
  await expect(page.getByRole('list', { name: 'Conversazione' }).getByRole('link').first()).toHaveAttribute('href', /^\/guida\//)
  await page.getByLabel('La tua domanda').fill('mi sono spariti tutti i contatti')
  await page.getByRole('button', { name: 'Chiedi' }).click()
  await page.waitForURL('**/assistenza/nuova?*chat=1*')
  await expect(page.getByLabel('Cosa è successo?')).toHaveValue(/spariti tutti i contatti/)
  await expect(page.getByRole('radio', { name: 'Non riesco a lavorare' })).toBeChecked()
})
