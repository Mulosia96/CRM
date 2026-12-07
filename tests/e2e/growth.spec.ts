import { expect, test } from './fixtures'
import { addContact, db, setModules } from './seed'

// Tappa 17 "Farsi trovare": the page appears only when the panel switches it on; the link with the site is made with
// one click; studies, weekly posts and the referral code of a customer.

test('Farsi trovare: collegamento, studio, post della settimana e codice del passaparola', async ({ page, loggedInOwner }, info) => {
  test.setTimeout(120_000)
  const { accountId } = loggedInOwner
  await page.goto('/farsi-trovare')
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Farsi trovare')

  await setModules(accountId, { growth: true })
  await page.goto('/farsi-trovare')
  await expect(page.getByRole('heading', { level: 1, name: 'Farsi trovare' })).toBeVisible()

  await page.getByLabel('Indirizzo della tua informativa privacy').fill('https://sito.example/privacy.html')
  await page.getByRole('button', { name: 'Prepara il collegamento' }).click()
  await expect(page.getByText('Il collegamento è pronto.')).toBeVisible()
  await expect(page.getByText('CRM_FORM_ID')).toBeVisible()

  await page.getByLabel('Settore').selectOption('ristorante')
  await page.getByLabel('Nome della zona').fill('Vasto')
  await page.getByRole('button', { name: 'Conta' }).click()
  await expect(page.getByText('Ristoranti – Vasto')).toBeVisible()
  // No worker here: the study stays in the queue.
  await db()`update public.market_studies set status = 'done', counts = ${db().json({ total: 84, withSite: 53, socialOnly: 20, nothing: 11 })} where account_id = ${accountId}`
  await page.reload()
  await expect(page.getByText('Su 84 ristoranti a Vasto, 31 non hanno un sito (37%).')).toBeVisible()

  await page.getByRole('switch', { name: 'Prepara due post a settimana' }).click()
  await page.getByLabel('Link nei post (facoltativo)').fill('https://sito.example/analisi.html')
  await page.getByRole('button', { name: 'Salva', exact: true }).click()
  await expect(page.getByText('Salvato: i post arrivano ogni lunedì mattina nel calendario social.')).toBeVisible()

  const mario = await addContact(accountId, { firstName: 'Mario' })
  await page.goto(`/contatti/${mario}`)
  if (info.project.name === 'mobile') await page.getByRole('tab', { name: 'Collegamenti' }).click()
  await page.getByRole('button', { name: 'Crea il codice' }).click()
  await expect(page.getByText(/^MARIO-[A-Z2-9]{4}$/)).toBeVisible()
})
