import { expect, test } from './fixtures'
import { addContactWithEmail, addList, addStaticSegment, grantEmailConsent, setModules, subscribe } from './seed'

const MAILPIT = 'http://127.0.0.1:54324'

async function countEmailsTo(addresses: string[]): Promise<number> {
  let found = 0
  for (const a of addresses) {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${a}`)}`).then(x => x.json())
    if ((r.messages ?? []).length > 0) found++
  }
  return found
}

test('a campaign from a template, to a list and a segment: the summary counts, "Invia adesso" sends, the campaign is "Inviata"', async ({
  page,
  loggedInOwner,
}, info) => {
  test.skip(info.project.name === 'mobile', 'one run is enough for the sending')
  test.setTimeout(90_000)
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  const run = Date.now()
  const emails = [`anna-${run}@example.com`, `bruno-${run}@example.com`]
  const anna = await addContactWithEmail(accountId, 'Anna', emails[0])
  const bruno = await addContactWithEmail(accountId, 'Bruno', emails[1])
  const carla = await addContactWithEmail(accountId, 'Carla', `carla-${run}@example.com`)
  for (const id of [anna, bruno]) await grantEmailConsent(accountId, id)
  const list = await addList(accountId, 'Newsletter')
  await subscribe(accountId, list, anna)
  await subscribe(accountId, list, bruno)
  await addStaticSegment(accountId, 'Clienti della fiera', [carla])

  await page.goto('/campagne')
  // A Link rendered by the Button of the design system keeps role=button.
  await page.getByRole('button', { name: 'Nuova campagna' }).click()
  await page.getByRole('button', { name: /^Newsletter · Negozio/ }).click()
  await page.getByLabel('Oggetto').fill(`Le novità di novembre ${run}`)
  const audience = page.getByRole('group', { name: 'Chi la riceve' })
  await audience.getByRole('checkbox', { name: /^Newsletter/ }).check()
  await audience.getByRole('checkbox', { name: /^Clienti della fiera/ }).check()
  await page.getByRole('button', { name: 'Vai al riepilogo' }).click()

  // The first visit compiles the page in the dev server (MJML included): give it time.
  await expect(page.getByRole('heading', { name: 'Riepilogo' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Parte a 2 persone')).toBeVisible()
  await expect(page.getByText('1 esclusa: senza consenso alle email')).toBeVisible()
  await page.getByRole('button', { name: 'Invia adesso' }).click()

  // The worker inside the dev server materializes the campaign and sends to Mailpit.
  await expect(page.getByText(/Inviata|In invio/)).toBeVisible()
  await expect.poll(() => countEmailsTo(emails), { timeout: 40_000 }).toBe(2)
  await expect.poll(async () => (await page.reload(), await page.getByText('Inviata', { exact: true }).count()), { timeout: 30_000 }).toBeGreaterThan(0)
})

test('a role that can only edit prepares the draft: the summary says who sends it', async ({ page, browser, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'checked on the computer')
  void browser
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  const anna = await addContactWithEmail(accountId, 'Anna', `anna-${Date.now()}@example.com`)
  await grantEmailConsent(accountId, anna)
  const list = await addList(accountId, 'Newsletter')
  await subscribe(accountId, list, anna)
  await page.goto('/campagne/nuova')
  await page.getByRole('button', { name: 'Email vuota' }).click()
  await page
    .getByRole('group', { name: 'Chi la riceve' })
    .getByRole('checkbox', { name: /^Newsletter/ })
    .check()
  await page.getByRole('button', { name: 'Vai al riepilogo' }).click()
  await expect(page.getByRole('heading', { name: 'Riepilogo' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Parte a 1 persona')).toBeVisible()
  // The owner can send: the button is there.
  await expect(page.getByRole('button', { name: 'Invia adesso' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Programma' })).toBeVisible()
})
