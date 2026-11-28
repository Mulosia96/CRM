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

    const image = page.waitForEvent('download')
    await page.getByRole('listitem', { name: 'Persone per città' }).getByRole('button', { name: 'Scarica come immagine' }).click()
    expect((await image).suggestedFilename()).toBe('persone-per-citta.png')
    const excel = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Scarica in Excel' }).click()
    expect((await excel).suggestedFilename()).toMatch(/^clienti-.*\.xlsx$/)
  }
})

test('the start page made personal: the same tiles, "Da fare oggi" fixed first, then back as it was', async ({ page, loggedInOwner }, info) => {
  await addContact(loggedInOwner.accountId, { firstName: 'Anna', city: 'Cagliari' })
  await page.goto('/inizio')
  await expect(page.getByRole('region', { name: 'Numeri principali' })).toBeVisible()
  await page.getByRole('button', { name: 'Personalizza' }).click()

  const todo = page.getByRole('listitem', { name: 'Da fare oggi' })
  await expect(todo).toBeVisible()
  await expect(page.getByRole('region', { name: 'Numeri principali' })).toBeVisible()
  if (info.project.name !== 'mobile') {
    await todo.getByRole('button', { name: 'Cambia il riquadro Da fare oggi' }).click()
    await expect(page.getByRole('menuitem', { name: 'Più largo' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Sposta prima' })).toHaveCount(0)
    await expect(page.getByRole('menuitem', { name: 'Togli dalla dashboard' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()
  }

  page.once('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Torna com’era' }).click()
  await expect(page.getByRole('button', { name: 'Personalizza' })).toBeVisible()
})
