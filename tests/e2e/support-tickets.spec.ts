import { expect, test } from './fixtures'
import { db } from './seed'

test('from "Aiuto" the person writes to the support and later reads the answer in their requests', async ({ page, loggedInOwner }) => {
  await page.goto('/contatti')
  await page.getByRole('button', { name: 'Aiuto' }).click()
  await page.getByRole('menuitem', { name: 'Scrivi all’assistenza' }).click()
  await page.waitForURL('**/assistenza/nuova?da=%2Fcontatti')
  await expect(page.getByText('Scrivi dalla pagina /contatti')).toBeVisible()
  await page.getByLabel('Non riesco a lavorare').check()
  await page.getByLabel('Cosa è successo?').fill('La lista dei contatti non si apre')
  await page.getByRole('button', { name: 'Invia' }).click()
  await page.waitForURL('**/assistenza?inviata=1')
  await expect(page.getByText('La lista dei contatti non si apre')).toBeVisible()
  await expect(page.getByText('In attesa di risposta')).toBeVisible()

  // Simone answers from the panel.
  await db()`insert into public.platform_admins (user_id) values (${loggedInOwner.userId})`
  await page.goto('/pannello/segnalazioni')
  await page.getByRole('link', { name: /Non riesco a lavorare · Pizzeria di prova/ }).click()
  await page.getByLabel('Risposta').fill('Sistemato, riprova')
  await page.getByRole('button', { name: 'Rispondi', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Risposta mandata')
  await page.goto('/assistenza')
  await expect(page.getByText('Sistemato, riprova')).toBeVisible()
  await expect(page.getByText('Risposta arrivata')).toBeVisible()
})
