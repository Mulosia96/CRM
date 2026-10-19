import { expect, test } from './fixtures'

test('a form pasted in another page sends the person to the CRM', async ({ page, loggedInOwner }, info) => {
  void loggedInOwner // logs in the owner
  await page.goto('/impostazioni/moduli')
  await page.getByLabel('Nome del modulo').fill('Contatti dal sito')
  await page.getByRole('button', { name: 'Crea modulo' }).click()
  await expect(page.getByRole('heading', { name: 'Contatti dal sito' })).toBeVisible()
  const snippet = await page.locator('code', { hasText: 'data-crm-form' }).first().textContent()
  expect(snippet).toMatch(/^<div data-crm-form="[0-9a-f-]{36}"><\/div><script src="http:\/\/localhost:3000\/f\/[0-9a-f-]{36}" async><\/script>$/)

  await page.setContent(`<!doctype html><html><head><title>Pizzeria</title></head><body><h1>Scrivici</h1>${snippet}</body></html>`)
  await page.getByLabel('Nome e cognome').fill('Giorgio Verdi')
  await page.getByLabel('Email', { exact: true }).fill('giorgio@example.com')
  await page.getByLabel('Messaggio').fill('Fate consegne a domicilio?')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Invia' }).click()
  await expect(page.getByText('Grazie! Ti ricontatteremo presto.')).toBeVisible()

  await page.goto('/contatti')
  await expect(page.getByText('giorgio@example.com')).toBeVisible()
  await page.getByRole('link', { name: /Giorgio/ }).first().click()
  // on phones the timeline is a tab of the person page
  if (info.project.name === 'mobile') await page.getByRole('tab', { name: 'Cronologia' }).click()
  await expect(page.getByText('Fate consegne a domicilio?')).toBeVisible()
})
