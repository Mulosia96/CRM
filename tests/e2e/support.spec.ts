import { expect, test } from './fixtures'

test('the owner lets the support in for 24 hours, everyone sees the band, and takes it back', async ({ page, loggedInOwner }) => {
  void loggedInOwner
  await page.goto('/impostazioni/utenti')
  await page.getByRole('button', { name: 'Dai accesso all’assistenza per 24 ore' }).click()
  const band = page.getByRole('region', { name: 'Accesso dell’assistenza' })
  await expect(band).toContainText('L’assistenza può vedere i dati fino al')
  await expect(page.getByText(/può vedere e sistemare i dati fino al/)).toBeVisible()
  await page.getByRole('button', { name: 'Togli l’accesso' }).click()
  await expect(band).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Dai accesso all’assistenza per 24 ore' })).toBeVisible()
})
