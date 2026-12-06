import { expect, test } from './fixtures'
import { addList, setModules } from './seed'

test('a form pasted in another page sends the person to the CRM', async ({ page, loggedInOwner }, info) => {
  void loggedInOwner // logs in the owner
  await page.goto('/contatti/moduli')
  await page.getByLabel('Nome del modulo').fill('Contatti dal sito')
  await page.getByLabel('Link alla tua informativa privacy (obbligatorio)').fill('https://pizzeria.example/privacy')
  await page.getByRole('button', { name: 'Crea modulo' }).click()
  await expect(page.getByRole('heading', { name: 'Contatti dal sito' })).toBeVisible()
  const snippet = await page.locator('code', { hasText: 'data-crm-form' }).first().textContent()
  expect(snippet).toMatch(/^<div data-crm-form="[0-9a-f-]{36}"><\/div><script src="http:\/\/localhost:3000\/f\/[0-9a-f-]{36}" async><\/script>$/)

  await page.setContent(`<!doctype html><html><head><title>Pizzeria</title></head><body><h1>Scrivici</h1>${snippet}</body></html>`)
  await page.getByLabel('Nome e cognome').fill('Giorgio Verdi')
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('giorgio@example.com')
  await page.getByLabel('Messaggio').fill('Fate consegne a domicilio?')
  await page.getByRole('checkbox').check()
  // A person takes more than 2 seconds: faster is treated as a robot by the anti-spam.
  await page.waitForTimeout(2100)
  await page.getByRole('button', { name: 'Invia' }).click()
  await expect(page.getByText('Grazie! Ti ricontatteremo presto.')).toBeVisible()

  await page.goto('/contatti')
  await expect(page.getByText('giorgio@example.com')).toBeVisible()
  await page.getByRole('link', { name: /Giorgio/ }).first().click()
  // on phones the timeline is a tab of the person page
  if (info.project.name === 'mobile') await page.getByRole('tab', { name: 'Cronologia' }).click()
  await expect(page.getByText('Fate consegne a domicilio?')).toBeVisible()
})

const MAILPIT = 'http://127.0.0.1:54324'

/** The link in the newest email sent to `to` (local Mailpit), as in invite.spec.ts. */
async function linkFromEmail(to: string, contains: string): Promise<string> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`).then(r => r.json())
    const id = search.messages?.[0]?.ID
    if (id) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${id}`).then(r => r.json())
      const href = [...(message.HTML ?? '').matchAll(/href="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&')).find(h => h.includes(contains))
      if (href) return href
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error(`no email for ${to}`)
}

test('a form that subscribes to a list sends the confirmation email; the button confirms', async ({ page, browser, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'one run is enough for the email flow')
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  await addList(accountId, 'Newsletter')
  await page.goto('/contatti/moduli')
  await page.getByLabel('Nome del modulo').fill('Iscriviti alla newsletter')
  await page.getByLabel('Link alla tua informativa privacy (obbligatorio)').fill('https://pizzeria.example/privacy')
  await page.getByLabel('Iscrivi alla lista').selectOption({ label: 'Newsletter' })
  await page.getByRole('button', { name: 'Crea modulo' }).click()
  await expect(page.getByRole('heading', { name: 'Iscriviti alla newsletter' })).toBeVisible()
  const snippet = await page.locator('code', { hasText: 'data-crm-form' }).first().textContent()

  const email = `giada-${Date.now()}@example.com`
  const visitor = await browser.newPage()
  await visitor.setContent(`<!doctype html><html><head><title>Pizzeria</title></head><body>${snippet}</body></html>`)
  await visitor.getByRole('textbox', { name: 'Email', exact: true }).fill(email)
  await visitor.getByRole('checkbox').check()
  // A person takes more than 2 seconds: faster is treated as a robot by the anti-spam.
  await visitor.waitForTimeout(2100)
  await visitor.getByRole('button', { name: 'Invia' }).click()
  await expect(visitor.getByText('Grazie!')).toBeVisible()

  // The worker inside the dev server sends the confirmation to Mailpit.
  const link = await linkFromEmail(email, '/conferma/')
  await visitor.goto(link)
  await visitor.getByRole('button', { name: 'Conferma l’iscrizione' }).click()
  await expect(visitor.getByRole('heading', { name: 'Iscrizione confermata a Newsletter' })).toBeVisible()
  await visitor.close()
})
