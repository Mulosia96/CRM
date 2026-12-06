import { expect, login, test } from './fixtures'
import { addContact, addContactWithEmail, createAccount, createUser, db, setModules } from './seed'

const MAILPIT = 'http://127.0.0.1:54324'

test('a deal for a person: created, moved on the board from the menu, lost with a reason', async ({ page, loggedInOwner }, info) => {
  const { accountId } = loggedInOwner
  await setModules(accountId, { sales: true })
  await addContact(accountId, { firstName: 'Anna' })

  await page.goto('/trattative')
  await expect(page.getByText('Ancora nessuna trattativa')).toBeVisible()
  await page.getByRole('button', { name: 'Nuova trattativa' }).click()
  await page.getByLabel('Titolo').fill('Cucina su misura')
  await page.getByLabel('Valore (€, IVA esclusa)').fill('8.500')
  await page.getByLabel('Persona').fill('Ann')
  await page.getByRole('button', { name: /^Anna/ }).click()
  await page.getByRole('button', { name: 'Crea la trattativa' }).click()
  await page.waitForURL(/\/trattative\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Cucina su misura' })).toBeVisible()
  await expect(page.getByText('8.500,00 €').first()).toBeVisible()

  await page.goto('/trattative')
  if (info.project.name === 'mobile') await page.getByRole('tab', { name: /Nuovo contatto/ }).click()
  await page.screenshot({ path: `/tmp/claude-0/shots/board-${info.project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Sposta Cucina su misura' }).click()
  await page.getByRole('menuitem', { name: 'Sposta in “In trattativa”' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Cucina su misura' })).toHaveText('Cucina su misura: spostata in “In trattativa”.')
  await page.reload()
  if (info.project.name === 'mobile') await page.getByRole('tab', { name: /In trattativa/ }).click()
  await expect(page.getByRole('region', { name: 'In trattativa' }).getByRole('link', { name: 'Cucina su misura' })).toBeVisible()

  await page.getByRole('button', { name: 'Sposta Cucina su misura' }).click()
  await page.getByRole('menuitem', { name: 'Sposta in “Persa”' }).click()
  await expect(page.getByRole('dialog', { name: 'Perché è persa?' })).toBeVisible()
  await page.getByLabel('Ha scelto un concorrente').check()
  await page.getByRole('button', { name: 'Segna come persa' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Cucina su misura' })).toHaveText('Cucina su misura: spostata in “Persa”.')

  await page.goto('/trattative?vista=tabella')
  await expect(page.getByRole('cell', { name: 'Persa' })).toBeVisible()
  await page.getByRole('link', { name: 'Cucina su misura' }).click()
  await expect(page.getByText('Ha scelto un concorrente').first()).toBeVisible()
  await page.screenshot({ path: `/tmp/claude-0/shots/deal-${info.project.name}.png`, fullPage: true })
})

test('a quote from a deal: lines by hand, totals as you type, given by hand, accepted and the deal won', async ({ page, loggedInOwner }, info) => {
  const { accountId } = loggedInOwner
  await setModules(accountId, { sales: true })
  await addContact(accountId, { firstName: 'Bruno' })

  await page.goto('/impostazioni/attivita')
  await page.getByLabel('Ragione sociale').fill('Idraulica Bianchi srl')
  await page.getByLabel('Condizioni').fill('Pagamento a 30 giorni.')
  await page.getByRole('button', { name: 'Salva' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Dati salvati' })).toBeVisible()

  await page.goto('/trattative/nuova')
  await page.getByLabel('Titolo').fill('Bagno Bruno')
  await page.getByLabel('Persona').fill('Bru')
  await page.getByRole('button', { name: /^Bruno/ }).click()
  await page.getByRole('button', { name: 'Crea la trattativa' }).click()
  await page.waitForURL(/\/trattative\/[0-9a-f-]{36}$/)
  await page.getByRole('button', { name: 'Nuovo preventivo' }).click()
  await page.waitForURL(/\/preventivi\/[0-9a-f-]{36}$/)
  await expect(page.getByLabel('Condizioni')).toHaveValue('Pagamento a 30 giorni.')

  const row = page.getByRole('listitem', { name: 'Riga 1' })
  await row.getByLabel('Descrizione').fill('Ora di lavoro')
  await row.getByLabel('Quantità').fill('1,5')
  await row.getByLabel('Prezzo (€)').fill('40')
  await expect(page.getByText('73,20 €')).toBeVisible() // 60 + 22%
  await page.screenshot({ path: `/tmp/claude-0/shots/quote-editor-${info.project.name}.png`, fullPage: true })

  page.on('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Consegnato a mano' }).click()
  const year = new Date().getFullYear()
  await expect(page.getByRole('heading', { name: `Preventivo ${year}-001` })).toBeVisible()
  await page.getByRole('button', { name: 'Il cliente ha accettato' }).click()
  await page.getByRole('button', { name: 'Sì, è vinta' }).click()
  await expect(page.getByRole('button', { name: 'Sì, è vinta' })).toBeHidden()

  const pdf = await page.request.get(page.url() + '/pdf')
  expect(pdf.headers()['content-type']).toBe('application/pdf')
  await page.getByRole('link', { name: 'Bagno Bruno' }).first().click()
  await expect(page.getByRole('combobox', { name: 'Fase' }).locator('option:checked')).toHaveText('Vinta')
  await expect(page.getByRole('link', { name: `N. ${year}-001 · Bagno Bruno` })).toContainText('Accettato')
})

test('a quote sent by email arrives with its PDF and answers to the business', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'one run is enough for the sending')
  test.setTimeout(90_000)
  const { accountId } = loggedInOwner
  const run = Date.now()
  await setModules(accountId, { sales: true })
  await addContactWithEmail(accountId, 'Carla', `carla-${run}@example.com`)

  await page.goto('/impostazioni/attivita')
  await page.getByLabel('Ragione sociale').fill(`Bianchi ${run}`)
  await page.getByLabel('Email').fill('ufficio@bianchi.example.it')
  await page.getByRole('button', { name: 'Salva' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Dati salvati' })).toBeVisible()

  await page.goto('/trattative/preventivi/nuovo')
  await page.getByLabel('Persona').fill('Carl')
  await page.getByRole('button', { name: /^Carla/ }).click()
  await page.getByRole('button', { name: 'Crea la bozza' }).click()
  await page.waitForURL(/\/preventivi\/[0-9a-f-]{36}$/)
  const row = page.getByRole('listitem', { name: 'Riga 1' })
  await row.getByLabel('Descrizione').fill('Sopralluogo')
  await row.getByLabel('Prezzo (€)').fill('50')
  await page.getByRole('button', { name: 'Invia al cliente' }).click()
  const dialog = page.getByRole('dialog', { name: 'Invia il preventivo al cliente' })
  await expect(dialog.getByText(`carla-${run}@example.com`)).toBeVisible()
  await expect(dialog.getByLabel('Messaggio')).toHaveValue(/^Buongiorno Carla,/)
  await dialog.getByRole('button', { name: 'Invia' }).click()
  const year = new Date().getFullYear()
  await expect(page.getByRole('heading', { name: `Preventivo ${year}-001` })).toBeVisible()

  const subject = `Preventivo ${year}-001 – Bianchi ${run}`
  const find = async () => {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"${subject}"`)}`).then(x => x.json())
    return (r.messages ?? [])[0] as { ID: string } | undefined
  }
  await expect.poll(find, { timeout: 40_000 }).toBeTruthy()
  const full = await fetch(`${MAILPIT}/api/v1/message/${(await find())!.ID}`).then(x => x.json())
  expect(full.ReplyTo.map((a: { Address: string }) => a.Address)).toEqual(['ufficio@bianchi.example.it'])
  expect(full.Attachments.map((a: { FileName: string; ContentType: string }) => [a.FileName, a.ContentType])).toEqual([
    [`preventivo-${year}-001.pdf`, 'application/pdf'],
  ])
})

test('a reminder from a deal shows in "Da fare oggi", is postponed and done', async ({ page, loggedInOwner }) => {
  const { accountId } = loggedInOwner
  await setModules(accountId, { sales: true })
  await addContact(accountId, { firstName: 'Dario' })

  await page.goto('/trattative/nuova')
  await page.getByLabel('Titolo').fill('Infissi Dario')
  await page.getByLabel('Persona').fill('Dar')
  await page.getByRole('button', { name: /^Dario/ }).click()
  await page.getByRole('button', { name: 'Crea la trattativa' }).click()
  await page.waitForURL(/\/trattative\/[0-9a-f-]{36}$/)

  await page.getByRole('button', { name: 'Aggiungi un promemoria' }).click()
  const form = page.getByRole('form', { name: 'Nuovo promemoria' })
  await form.getByLabel('Cosa c’è da fare').fill('Richiamare Dario')
  await form.getByRole('button', { name: 'Oggi' }).click()
  await form.getByRole('button', { name: 'Aggiungi' }).click()
  await expect(page.getByText('Richiamare Dario')).toBeVisible()

  await page.goto('/inizio')
  const reminder = page.getByRole('listitem').filter({ hasText: 'Richiamare Dario' })
  await expect(reminder).toContainText('Oggi')
  await expect(reminder.getByRole('link', { name: 'Infissi Dario' })).toBeVisible()
  await reminder.getByRole('button', { name: 'Sposta a domani: Richiamare Dario' }).click()
  await expect(page.getByText('Richiamare Dario')).toBeHidden()

  await page.goto('/promemoria')
  await expect(page.getByRole('listitem').filter({ hasText: 'Richiamare Dario' })).toContainText('Domani')
  await page.getByRole('button', { name: 'Fatto: Richiamare Dario' }).click()
  await expect(page.getByText('Richiamare Dario')).toBeHidden()
  await page.getByRole('link', { name: 'Fatti' }).click()
  await expect(page.getByRole('button', { name: 'Segna da fare: Richiamare Dario' })).toBeVisible()
})

test('the ready-made dashboard "Trattative" and the open deals on the start page', async ({ page, loggedInOwner }, info) => {
  test.setTimeout(90_000)
  const { accountId } = loggedInOwner
  await setModules(accountId, { sales: true })
  await addContact(accountId, { firstName: 'Elena' })
  await page.goto('/trattative/nuova')
  await page.getByLabel('Titolo').fill('Tetto Elena')
  await page.getByLabel('Valore (€, IVA esclusa)').fill('12.000')
  await page.getByRole('button', { name: 'Crea la trattativa' }).click()
  await page.waitForURL(/\/trattative\/[0-9a-f-]{36}$/)

  await page.goto('/inizio')
  await expect(page.getByRole('group', { name: 'Trattative aperte: 1' })).toContainText('12.000 €')

  await page.goto('/report/pronti/trattative')
  await page.getByRole('button', { name: 'Tienila tra le dashboard' }).click()
  await page.waitForURL('**/report/dashboard/**')
  await expect(page.getByText('Carico…')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Valore aperto per fase' })).toBeVisible()
  await page.screenshot({ path: `/tmp/claude-0/shots/sales-dashboard-${info.project.name}.png`, fullPage: true })
})

test('the menu opens Preventivi under Trattative and Prodotti in the main group, and Ctrl+K offers the sales actions', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'the sub-pages are in the computer menu')
  await setModules(loggedInOwner.accountId, { sales: true })
  await page.goto('/trattative')
  const nav = page.getByRole('navigation', { name: 'Menu principale' })
  await nav.getByRole('link', { name: 'Preventivi' }).click()
  await page.waitForURL('**/trattative/preventivi')
  await expect(nav.getByRole('link', { name: 'Preventivi' })).toHaveAttribute('aria-current', 'page')
  await expect(nav.getByRole('link', { name: 'Trattative' })).not.toHaveAttribute('aria-current', 'page')
  await nav.getByRole('link', { name: 'Prodotti' }).click()
  await page.waitForURL('**/prodotti')
  await page.goto('/trattative/catalogo')
  await page.waitForURL('**/prodotti')
  await page.goto('/contatti')
  await expect(nav.getByRole('link', { name: 'Preventivi' })).toHaveCount(0)

  await page.waitForLoadState('networkidle')
  await page.keyboard.press('Control+k')
  await page.getByLabel('Cerca persone, aziende, segmenti o azioni').fill('preventivo')
  await expect(page.getByRole('option', { name: 'Nuovo preventivo', exact: true })).toBeVisible()
  await page.getByLabel('Cerca persone, aziende, segmenti o azioni').fill('nuova trattativa')
  await page.getByRole('option', { name: 'Nuova trattativa', exact: true }).click()
  await page.waitForURL('**/trattative/nuova')
})

test('a role without "Inviare" prepares a quote from the catalog and cannot give it', async ({ page }, info) => {
  const owner = await createUser()
  const { accountId } = await createAccount(owner.userId, 'Infissi Melis')
  const seller = await createUser()
  const sql = db()
  const [role] = await sql`
    insert into public.roles (account_id, name, permissions)
    values (${accountId}, 'Venditore junior', ${sql.json({ contacts: ['view', 'edit'], sales: ['view', 'edit'] })}) returning id`
  await sql`insert into public.memberships (account_id, user_id, role_id) values (${accountId}, ${seller.userId}, ${role.id})`
  await sql`insert into public.catalog_items (account_id, name, unit_price_cents, vat_rate, unit) values (${accountId}, 'Finestra in PVC', 45000, 22, 'pezzo')`
  const contact = await addContact(accountId, { firstName: 'Carla' })
  const [quote] = await sql`insert into public.quotes (account_id, contact_id, valid_until) values (${accountId}, ${contact}, current_date + 30) returning id`

  await login(page, seller.email)
  await page.goto(`/trattative/preventivi/${quote.id}`)
  await page.getByLabel('Aggiungi un prodotto').fill('fines')
  await page.getByRole('button', { name: /Finestra in PVC/ }).click()
  await expect(page.getByText('549,00 €').first()).toBeVisible() // 450 + 22%
  await page.getByRole('button', { name: 'Salva la bozza' }).click()
  await expect(page.getByText('Bozza salvata.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Invia al cliente' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Consegnato a mano' })).toHaveCount(0)
  await page.screenshot({ path: `/tmp/claude-0/shots/quote-no-send-${info.project.name}.png`, fullPage: true })
})
