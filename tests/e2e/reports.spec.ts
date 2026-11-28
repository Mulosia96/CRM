import { expect, test } from './fixtures'
import { addContact } from './seed'

test('a report by city, saved, on a new dashboard, then made wider from the tile menu', async ({ page, loggedInOwner }, info) => {
  const { accountId } = loggedInOwner
  await addContact(accountId, { firstName: 'Anna', city: 'Cagliari' })
  await addContact(accountId, { firstName: 'Bruno', city: 'Cagliari' })
  await addContact(accountId, { firstName: 'Carla', city: 'Sassari' })

  await page.goto('/report')
  await expect(page.getByText('Ancora nessuna dashboard.')).toBeVisible()
  await page.getByRole('button', { name: 'Nuova dashboard' }).click()
  await page.getByLabel('Nome').fill('Clienti')
  await page.getByRole('button', { name: 'Crea' }).click()
  await page.waitForURL('**/report/dashboard/**')
  await expect(page.getByText('Questa dashboard è vuota')).toBeVisible()

  await page.getByRole('button', { name: 'Aggiungi un riquadro' }).click()
  await page.getByRole('button', { name: 'Crea un report nuovo' }).click()
  await page.waitForURL('**/report/nuovo?dashboard=**')
  await page.getByLabel('Prima divisione').selectOption({ label: 'Città' })
  await page.getByLabel('Nome', { exact: true }).fill('Persone per città')
  await page.getByRole('button', { name: 'Salva il report' }).click()
  await page.waitForURL('**/report/dashboard/**')

  const tile = page.getByRole('listitem', { name: 'Persone per città' })
  await expect(tile).toBeVisible()
  await expect(tile.getByText('Cagliari').first()).toBeVisible()
  if (info.project.name !== 'mobile') {
    await tile.getByRole('button', { name: 'Cambia il riquadro Persone per città' }).click()
    await page.getByRole('menuitem', { name: 'Più largo' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'grande' })).toBeAttached()
    await page.reload()
    await expect(page.getByRole('listitem', { name: 'Persone per città' })).toHaveClass(/md:col-span-9/)
  }
})
