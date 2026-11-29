import { expect, test } from './fixtures'
import { addContact, setModules } from './seed'

test('a deal for a person: created, moved on the board from the menu, lost with a reason', async ({ page, loggedInOwner }, info) => {
  const { accountId } = loggedInOwner
  await setModules(accountId, { sales: true })
  await addContact(accountId, { firstName: 'Anna' })

  await page.goto('/trattative')
  await expect(page.getByText('Ancora nessuna trattativa')).toBeVisible()
  await page.getByRole('button', { name: 'Nuova trattativa' }).click()
  await page.getByLabel('Titolo').fill('Cucina su misura')
  await page.getByLabel('Valore (€, IVA esclusa)').fill('8.500')
  await page.getByLabel('Persona').fill('Ann')
  await page.getByRole('button', { name: /^Anna/ }).click()
  await page.getByRole('button', { name: 'Crea la trattativa' }).click()
  await page.waitForURL(/\/trattative\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Cucina su misura' })).toBeVisible()
  await expect(page.getByText('8.500,00 €').first()).toBeVisible()

  await page.goto('/trattative')
  if (info.project.name === 'mobile') await page.getByRole('tab', { name: /Nuovo contatto/ }).click()
  await page.screenshot({ path: `/tmp/claude-0/shots/board-${info.project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Sposta Cucina su misura' }).click()
  await page.getByRole('menuitem', { name: 'Sposta in “In trattativa”' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Cucina su misura' })).toHaveText('Cucina su misura: spostata in “In trattativa”.')
  await page.reload()
  if (info.project.name === 'mobile') await page.getByRole('tab', { name: /In trattativa/ }).click()
  await expect(page.getByRole('region', { name: 'In trattativa' }).getByRole('link', { name: 'Cucina su misura' })).toBeVisible()

  await page.getByRole('button', { name: 'Sposta Cucina su misura' }).click()
  await page.getByRole('menuitem', { name: 'Sposta in “Persa”' }).click()
  await expect(page.getByRole('dialog', { name: 'Perché è persa?' })).toBeVisible()
  await page.getByLabel('Ha scelto un concorrente').check()
  await page.getByRole('button', { name: 'Segna come persa' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Cucina su misura' })).toHaveText('Cucina su misura: spostata in “Persa”.')

  await page.goto('/trattative?vista=tabella')
  await expect(page.getByRole('cell', { name: 'Persa' })).toBeVisible()
  await page.getByRole('link', { name: 'Cucina su misura' }).click()
  await expect(page.getByText('Ha scelto un concorrente').first()).toBeVisible()
  await page.screenshot({ path: `/tmp/claude-0/shots/deal-${info.project.name}.png`, fullPage: true })
})
