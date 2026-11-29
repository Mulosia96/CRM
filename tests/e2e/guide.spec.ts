import { expect, test } from './fixtures'

test('a question in the search bar leads to the right part of the guide', async ({ page, loggedInOwner }) => {
  void loggedInOwner
  await page.goto('/contatti')
  await page.getByRole('link', { name: 'Come funziona?' }).click()
  await page.waitForURL('**/guida/contatti')
  await expect(page.getByRole('heading', { name: 'Contatti e aziende', level: 1 })).toBeVisible()

  await page.keyboard.press('Control+k')
  await page.getByLabel('Cerca persone, aziende, segmenti o azioni').fill('come esporto i contatti')
  const hit = page.getByRole('option', { name: /^Import ed export/ }).first()
  await expect(hit).toBeVisible()
  await hit.click()
  await page.waitForURL('**/guida/import-export#*')
  await expect(page.getByRole('heading', { name: 'Import ed export', level: 1 })).toBeVisible()

  await page.goto('/guida?q=sola+lettura')
  await expect(page.getByRole('link', { name: /^Abbonamento/ }).first()).toBeVisible()
})

test('during the trial the owner sees a quiet line on the start page and finds the plan from the search bar', async ({ page, loggedInOwner }) => {
  void loggedInOwner
  await page.goto('/inizio')
  await expect(page.getByText(/Prova gratuita: mancano \d+ giorni/)).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByLabel('Cerca persone, aziende, segmenti o azioni').fill('abbonamento')
  await page.getByRole('option', { name: 'Abbonamento', exact: true }).click()
  await page.waitForURL('**/impostazioni/abbonamento')
})
