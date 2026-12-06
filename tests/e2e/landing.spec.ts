import { expect, test } from './fixtures'

// Tappa 13: a landing page from a ready template to a visitor who sends the form.

test('from a template to the published page, and a visitor who writes', async ({ page, browser, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'one run is enough for the whole path')
  void loggedInOwner

  // The privacy link of the business: the forms of the templates take it from here.
  await page.goto('/contatti/moduli')
  await page.getByLabel('Nome del modulo').fill('Contatti dal sito')
  await page.getByLabel('Link alla tua informativa privacy (obbligatorio)').fill('https://pizzeria.example/privacy')
  await page.getByRole('button', { name: 'Crea modulo' }).click()
  await expect(page.getByRole('heading', { name: 'Contatti dal sito' })).toBeVisible()

  await page.goto('/landing/nuova')
  await page.getByLabel('Nome della pagina').fill('Promo estate')
  await page.getByRole('radio', { name: /Raccolta contatti/ }).check()
  await page.getByRole('button', { name: 'Crea la pagina' }).click()
  await page.waitForURL(/\/landing\/[0-9a-f-]{36}$/)
  const editor = page.url()

  // The title changes in the options and in the preview.
  const sections = page.getByRole('list', { name: 'Sezioni della pagina' })
  await sections.getByRole('button', { name: 'Titolo Promo estate', exact: true }).click()
  await page.getByLabel('Testo del titolo').fill('Saldi d’estate')
  const preview = page.getByTestId('landing-preview')
  await expect(preview.getByRole('heading', { name: 'Saldi d’estate' })).toBeVisible()

  // With the keyboard: the title goes one place down, then back up.
  await sections.getByRole('button', { name: 'Sposta giù: Titolo Saldi d’estate' }).click()
  await expect(sections.getByRole('button', { name: 'Sposta su: Titolo Saldi d’estate' })).toBeEnabled()
  await sections.getByRole('button', { name: 'Sposta su: Titolo Saldi d’estate' }).click()
  await expect(sections.getByRole('button', { name: 'Sposta su: Titolo Saldi d’estate' })).toBeDisabled()

  // The preview on a phone is as wide as a phone.
  await page.getByRole('button', { name: 'Telefono' }).click()
  await expect(page.getByRole('button', { name: 'Telefono' })).toHaveAttribute('aria-pressed', 'true')
  expect((await preview.boundingBox())!.width).toBeLessThanOrEqual(376)

  await page.getByRole('button', { name: 'Pubblica', exact: true }).click()
  await expect(page.getByText('Pagina pubblicata')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pubblica le modifiche' })).toBeVisible()
  await page.getByText('Impostazioni della pagina').click()
  const url = (await page.locator('#lp-slug-help').textContent())!.replace(/ \(.*\)$/, '')
  expect(url).toMatch(/\/p\/pizzeria-di-prova(-\d+)?\/promo-estate$/)

  // A visitor, without being logged in.
  const visitor = await browser.newPage()
  await visitor.goto(url)
  await expect(visitor.getByRole('heading', { name: 'Saldi d’estate' })).toBeVisible()
  await visitor.getByRole('button', { name: 'Va bene' }).click()
  await visitor.getByLabel('Nome e cognome').fill('Marta Sanna')
  await visitor.getByRole('textbox', { name: 'Email', exact: true }).fill('marta@example.com')
  // A person takes more than 2 seconds: faster is treated as a robot by the anti-spam.
  await visitor.waitForTimeout(2100)
  await visitor.getByRole('button', { name: 'Invia' }).click()
  await expect(visitor.getByText('Grazie! Ti ricontatteremo presto.')).toBeVisible()
  await visitor.close()

  await page.goto('/contatti')
  await expect(page.getByText('marta@example.com')).toBeVisible()
  await page.goto(`${editor}/risultati`)
  await expect(page.getByRole('link', { name: 'Scarica il QR code (PNG)' })).toBeVisible()
  const qr = await page.request.get(`${editor}/qr?formato=png`)
  expect(qr.headers()['content-type']).toBe('image/png')
})
