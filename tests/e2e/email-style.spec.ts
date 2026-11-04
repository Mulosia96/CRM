import { expect, test } from './fixtures'
import { setModules } from './seed'

test('the style of the emails is saved and the preview follows it', async ({ page, loggedInOwner }) => {
  await setModules(loggedInOwner.accountId, { campaigns: true })
  await page.goto('/impostazioni')
  await page.getByRole('link', { name: /Stile delle email/ }).click()
  await expect(page.getByRole('heading', { name: 'Stile delle email' })).toBeVisible()

  await page.getByLabel('Nome del mittente').fill('Pizzeria Da Lucia')
  await page.getByLabel('Piè di pagina').fill('Via Roma 1, Cagliari')
  const preview = page.frameLocator('iframe[title="Anteprima dell’email"]')
  await expect(preview.getByText('Via Roma 1, Cagliari')).toBeVisible()
  await expect(preview.getByText('Ciao Mario, ecco le novità')).toBeVisible()

  await page.getByRole('button', { name: 'Salva lo stile' }).click()
  await expect(page.getByRole('status')).toHaveText('Stile salvato')
  await page.reload()
  await expect(page.getByLabel('Nome del mittente')).toHaveValue('Pizzeria Da Lucia')
})
