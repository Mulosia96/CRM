import { expect, login, test } from './fixtures'
import { addContact, addMembership, addOrder, createUser, setModules } from './seed'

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

test('a ready-made dashboard: moved, wider, another period, the same after reload; shown to Marketing, not to the cash desk', async ({
  page,
  browser,
  loggedInOwner,
}, info) => {
  test.setTimeout(90_000)
  const { accountId } = loggedInOwner
  await setModules(accountId, { orders: true })
  const anna = await addContact(accountId, { firstName: 'Anna', city: 'Cagliari' })
  await addOrder(accountId, { contactId: anna, totalCents: 2500 })

  await page.goto('/report/pronti/vendite')
  await page.getByRole('button', { name: 'Tienila tra le dashboard' }).click()
  await page.waitForURL('**/report/dashboard/**')
  const url = page.url().split('?')[0]
  if (info.project.name !== 'mobile') {
    const tile = page.getByRole('listitem', { name: 'Vendite per canale' })
    await tile.getByRole('button', { name: 'Cambia il riquadro Vendite per canale' }).click()
    await page.getByRole('menuitem', { name: 'Sposta prima' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'posizione 3' })).toBeAttached()
    await tile.getByRole('button', { name: 'Cambia il riquadro Vendite per canale' }).click()
    await page.getByRole('menuitem', { name: 'Più largo' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'grande' })).toBeAttached()
  }
  await page.getByLabel('Periodo').selectOption('anno')
  await page.waitForURL('**periodo=anno')
  await page.goto(url)
  await expect(page.getByLabel('Periodo')).toHaveValue('anno')
  if (info.project.name !== 'mobile') {
    const names = await page.getByRole('heading', { level: 2 }).allInnerTexts()
    expect(names.indexOf('Vendite per canale')).toBe(2)
    await expect(page.getByRole('listitem', { name: 'Vendite per canale' })).toHaveClass(/md:col-span-9/)
  }

  await page.getByRole('button', { name: 'Chi la vede' }).click()
  await page.getByRole('checkbox', { name: 'Marketing' }).check()
  await page.getByRole('button', { name: 'Salva' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  for (const [preset, sees] of [
    ['marketing', true],
    ['cassa', false],
  ] as const) {
    const user = await createUser()
    await addMembership(accountId, user.userId, preset)
    const ctx = await browser.newContext({ viewport: page.viewportSize() ?? undefined })
    const other = await ctx.newPage()
    await login(other, user.email)
    await other.goto(url)
    if (sees) await expect(other.getByRole('heading', { level: 1, name: 'Vendite' })).toBeVisible()
    else await expect(other.getByRole('heading', { name: 'Non hai accesso' })).toBeVisible()
    await ctx.close()
  }
})
