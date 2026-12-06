import { expect, test } from './fixtures'
import { addContactWithEmail, addList, addManualAutomation, setModules } from './seed'

test('the welcome from its template: the diagram shows its steps, a step is added and saved, an email opens in the editor', async ({
  page,
  loggedInOwner,
}, info) => {
  test.skip(info.project.name === 'mobile', 'checked on the computer')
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
  await page.getByRole('button', { name: /^Aggiungi un passo dopo/ }).last().click()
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

/** The blocks of the diagram, top to bottom, as they read. */
const blocks = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'I passi' }).locator('button[aria-pressed]').allInnerTexts()

test('blocks move with "Sposta" and by dragging; removing a "if… then…" keeps the side chosen', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'dragging is checked on the computer')
  test.setTimeout(90_000)
  await setModules(loggedInOwner.accountId, { campaigns: true })
  await addList(loggedInOwner.accountId, 'Newsletter')
  await page.goto('/automazioni/nuova')
  await page.getByRole('button', { name: /^Benvenuto in tre email/ }).click()
  await page.getByRole('button', { name: 'Crea' }).click()
  await expect(page.getByText('Partenza')).toBeVisible({ timeout: 30_000 })
  const before = await blocks(page)

  // With the keyboard: the first block goes to the end.
  await page.getByRole('button', { name: /^Sposta: / }).first().click()
  await expect(page.getByText('Scegli dove spostare il passo')).toBeVisible()
  await page.getByRole('button', { name: /^Sposta qui/ }).last().click()
  expect(await blocks(page)).toEqual([...before.slice(1), before[0]])

  // Dragging: the last block back on top.
  const grip = page.getByRole('button', { name: /^Trascina per spostare/ }).last()
  const target = page.getByRole('button', { name: 'Aggiungi un passo all’inizio' })
  const g = (await grip.boundingBox())!
  const t = (await target.boundingBox())!
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2)
  await page.mouse.down()
  await page.mouse.move(g.x + 20, g.y - 20, { steps: 5 })
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 15 })
  await page.mouse.up()
  expect(await blocks(page)).toEqual(before)

  // A "if… then…" at the end with a wait on the No side; removed keeping the No.
  await page.getByRole('button', { name: /^Aggiungi un passo dopo/ }).last().click()
  await page.getByRole('button', { name: 'Se… allora…', exact: true }).click()
  await page.getByRole('button', { name: 'Aggiungi un passo all’inizio nel No' }).click()
  await page.getByRole('button', { name: 'Aspetta', exact: true }).click()
  await page.getByRole('button', { name: /^Togli: Se/ }).click()
  await page.getByRole('alertdialog', { name: 'Quale ramo tieni?' }).getByRole('button', { name: 'Tieni il No' }).click()
  expect(await blocks(page)).toEqual([...before, 'Aspetta 1 giorno'])

  await page.getByRole('button', { name: 'Adatta' }).click()
  await page.getByRole('button', { name: 'Salva le modifiche' }).click()
  await expect(page.getByText('Modifiche salvate.')).toBeVisible()
})

test('on a phone the diagram reads top-down and the chosen block is set under it', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone only')
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  await page.goto('/automazioni/nuova')
  await page.getByRole('button', { name: /^Auguri di compleanno/ }).click()
  await expect(page.getByText('Partenza')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Adatta' })).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Il passo scelto' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Salva le modifiche' })).toBeVisible()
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

test('by hand: from the page of a person and from a search of the contacts', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'checked on the computer')
  test.setTimeout(90_000)
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  await addManualAutomation(accountId, 'Richiamo')
  const anna = await addContactWithEmail(accountId, 'Anna', `anna-${Date.now()}@example.com`)
  await addContactWithEmail(accountId, 'Annalisa', `annalisa-${Date.now()}@example.com`)

  await page.goto(`/contatti/${anna}`)
  await page.getByLabel('Automazione').selectOption({ label: 'Richiamo' })
  await page.getByRole('button', { name: 'Metti in automazione' }).click()
  await expect(page.getByText('È entrata 1 persona.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('link', { name: 'Richiamo' })).toBeVisible()

  await page.goto('/contatti?q=anna')
  await page.getByText('Metti in automazione tutte le 2 persone trovate').click()
  await page.getByRole('button', { name: 'Metti tutte' }).click()
  await expect(page.getByText(/^È entrata 1 persona; 1 persona no: già dentro/)).toBeVisible({ timeout: 30_000 })
})
