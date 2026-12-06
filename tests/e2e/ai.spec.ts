import { expect, test } from './fixtures'
import { addContact, addDraftCampaign, addList, db, grantEmailConsent, setModules } from './seed'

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

test('6. the help answers from the guide; a serious case opens the request to the support', async ({ page, loggedInOwner }) => {
  void loggedInOwner // signed in as an owner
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

test('7. the owner writes the tone, asks a campaign and picks a draft in the editor', async ({ page, loggedInOwner }) => {
  await setModules(loggedInOwner.accountId, { campaigns: true })
  const list = await addList(loggedInOwner.accountId, 'Newsletter')
  const draft = await addDraftCampaign(loggedInOwner.accountId, 'Natale', [list])
  await page.goto('/impostazioni/assistente')
  await page.getByLabel('Il tono della tua attività').fill('Diamo del tu, frasi brevi')
  await page.getByRole('button', { name: 'Salva' }).click()
  await expect(page.getByRole('status')).toBeVisible()

  await page.goto(`/campagne/${draft}/modifica?passo=3`)
  await page.getByRole('button', { name: 'Fatti aiutare' }).click()
  await page.getByLabel('Cosa vuoi dire?').fill('promo di Natale, 10% sui soggiorni di gennaio')
  await page.getByRole('button', { name: 'Scrivi le bozze' }).click()
  await page.getByRole('button', { name: 'Usa la bozza 1' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByLabel('Oggetto')).not.toHaveValue('')
  const [{ n }] = await db()`select count(*)::int as n from public.email_messages where account_id = ${loggedInOwner.accountId}`
  expect(n).toBe(0)
})

test('8. a question becomes a report that can be saved', async ({ page, loggedInOwner }) => {
  await addContact(loggedInOwner.accountId, { firstName: 'Anna', city: 'Cagliari' })
  await page.goto('/report/nuovo')
  await page.getByLabel('Chiedi un report a parole').fill('quante persone ho per città?')
  await page.getByRole('button', { name: 'Chiedi', exact: true }).click()
  await expect(page.getByText('Ho capito:')).toBeVisible()
  await page.getByLabel('Nome', { exact: true }).fill('Persone per città (IA)')
  await page.getByRole('button', { name: 'Salva il report' }).click()
  await page.waitForURL(/\/report\/[0-9a-f-]{36}/)
  const [{ n }] = await db()`select count(*)::int as n from public.reports where account_id = ${loggedInOwner.accountId}`
  expect(n).toBe(1)
})

test('9. when the credits are finished the CRM says so', async ({ page, loggedInOwner }) => {
  await db()`insert into public.ai_usage (account_id, task, credits, status) values (${loggedInOwner.accountId}, 'email', 100, 'done')`
  await page.goto('/contatti/sistema')
  await page.getByLabel('L’elenco').fill('Mario Rossi 345 1234567')
  await page.getByRole('button', { name: 'Sistema l’elenco' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Hai usato tutti i crediti IA' })).toBeVisible()
})

test('10. on Base the assistant is only offered, but the help answers and a serious case reaches the support', async ({ page, loggedInOwner }) => {
  await db()`update public.subscriptions set plan_key = 'base', status = 'active', period = 'month' where account_id = ${loggedInOwner.accountId}`
  await page.goto('/contatti')
  await expect(page.getByRole('heading', { level: 1, name: 'Contatti' })).toBeVisible()
  // The owner sees only where to get the assistant; no "Fatti aiutare" and no assistant pages.
  await page.getByRole('button', { name: 'Assistente', exact: true }).click()
  await expect(page.getByRole('dialog').getByText('L’assistente IA è nel piano Pro.')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.goto('/contatti/sistema')
  await expect(page.getByRole('heading', { level: 1, name: 'Sistema un elenco' })).toHaveCount(0)
  await page.goto('/aiuto')
  await page.getByLabel('La tua domanda').fill('come importo un file Excel?')
  await page.getByRole('button', { name: 'Chiedi' }).click()
  await expect(page.getByText(/^Ecco cosa dice la guida/)).toBeVisible()
  await page.getByLabel('La tua domanda').fill('ho perso tutti i contatti, sono spariti')
  await page.getByRole('button', { name: 'Chiedi' }).click()
  await page.waitForURL('**/assistenza/nuova?*chat=1*')
  await page.getByRole('button', { name: 'Invia' }).click()
  await page.waitForURL('**/assistenza?inviata=1')
  const [t] = await db()`select severity, message from public.support_tickets where account_id = ${loggedInOwner.accountId}`
  expect(t.severity).toBe('blocking')
  expect(t.message).toContain('spariti')
})
