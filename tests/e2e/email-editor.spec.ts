import { expect, test } from './fixtures'
import { setModules } from './seed'

const MAILPIT = 'http://127.0.0.1:54324'

async function emailWithSubject(subject: string): Promise<{ HTML: string; Subject: string }> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"${subject}"`)}`).then(r => r.json())
    const id = search.messages?.[0]?.ID
    if (id) return fetch(`${MAILPIT}/api/v1/message/${id}`).then(r => r.json())
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error(`no email "${subject}"`)
}

test('write an email from a template: edit, add and move a block, preview on phone, test email, save as template', async ({ page, loggedInOwner }, info) => {
  await setModules(loggedInOwner.accountId, { campaigns: true })
  // Step 1 makes the draft, step 3 starts the email from a template.
  await page.goto('/campagne/nuova')
  await page.getByRole('button', { name: 'Avanti: A chi' }).click()
  await page.getByRole('button', { name: 'Avanti: Contenuto' }).click({ timeout: 30_000 })
  await page.getByRole('button', { name: /^Promozione · Negozio/ }).click({ timeout: 30_000 })

  const blocks = page.getByRole('list', { name: 'Blocchi dell’email' })
  await blocks.getByRole('button', { name: /^Titolo/ }).click()
  const unique = `Saldi di novembre ${Date.now()}`
  await page.getByLabel('Testo del titolo').fill(unique)
  await page.getByRole('button', { name: 'Inserisci campo' }).click()
  await page.getByRole('menuitem', { name: 'Nome', exact: true }).click()

  await page.getByRole('button', { name: 'Aggiungi blocco' }).click()
  await page.getByRole('menuitem', { name: 'Pulsante' }).click()
  await page.getByLabel('Testo del pulsante').fill('Prenota ora')
  // The new button is last: two steps up puts it before the old button and the footer.
  await blocks.getByRole('button', { name: 'Sposta su: Pulsante Prenota ora' }).click()
  await blocks.getByRole('button', { name: 'Sposta su: Pulsante Prenota ora' }).click()
  const labels = await blocks.getByRole('listitem').allInnerTexts()
  expect(labels.findIndex(l => l.includes('Prenota ora'))).toBeLessThan(labels.findIndex(l => l.includes('Vedi le offerte')))

  await page.getByRole('button', { name: 'Telefono' }).click()
  // dnd-kit adds its own (empty) status region for screen readers: messages are found by their text.
  const preview = page.frameLocator('iframe[title="Anteprima dell’email"]')
  await expect(preview.getByText(`${unique} Mario`)).toBeVisible()
  await expect(page.locator('iframe[title="Anteprima dell’email"]')).toHaveAttribute('width', '375')

  // Moving to another step saves the draft: back on the content, the title is there.
  await page.getByRole('button', { name: 'Avanti: Quando' }).click()
  await expect(page.getByRole('radio', { name: /^Appena la invii/ })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Indietro' }).click()
  await expect(blocks.getByRole('button', { name: /^Titolo/ })).toContainText(unique, { timeout: 30_000 })

  if (info.project.name === 'desktop') {
    // A subject of this run only: Mailpit keeps the emails of the previous runs.
    await page.getByLabel('Oggetto').fill(`Offerte ${unique}`)
    await page.getByRole('button', { name: 'Mandami una prova' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Prova in partenza' })).toBeVisible()
    const email = await emailWithSubject(`[Prova] Offerte ${unique}`)
    expect(email.HTML).toContain(unique)
  }

  await page.getByRole('button', { name: 'Salva come modello' }).click()
  await page.getByLabel('Nome del modello').fill('Promo di novembre')
  await page.getByRole('button', { name: 'Salva il modello' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Modello salvato' })).toBeVisible()
  await page.getByRole('button', { name: 'Cambia modello' }).click()
  await expect(page.getByRole('button', { name: /^Promo di novembre/ })).toBeVisible()
})
