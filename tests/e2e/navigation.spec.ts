import { expect, test } from './fixtures'

test('desktop menu: groups, collapse remembered, Ctrl+K search', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'side menu is for computers')
  void loggedInOwner
  await page.goto('/inizio')
  const menu = page.getByRole('navigation', { name: 'Menu principale' })
  await expect(menu.getByRole('group', { name: 'Marketing' }).getByRole('link', { name: 'Segmenti' })).toBeVisible()

  await expect(menu).toHaveAttribute('data-collapsed', 'false')
  await page.getByRole('button', { name: 'Restringi menu' }).click()
  await expect(menu).toHaveAttribute('data-collapsed', 'true')
  await expect(menu.getByRole('link', { name: 'Contatti' })).toBeVisible() // still reachable, by icon
  await page.waitForTimeout(500)
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Menu principale' })).toHaveAttribute('data-collapsed', 'true')
  await page.getByRole('button', { name: 'Allarga menu' }).click()
  await expect(page.getByRole('navigation', { name: 'Menu principale' })).toHaveAttribute('data-collapsed', 'false')

  await expect(page.getByRole('button', { name: /Cerca o scrivi un’azione/ })).toBeVisible()
  await page.keyboard.press('Control+k')
  await expect(page.getByLabel('Cerca persone, aziende, segmenti o azioni')).toBeVisible()
})

test('phone: "Altro" has the theme and the settings', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name !== 'mobile', 'bottom bar is for phones')
  void loggedInOwner
  await page.goto('/inizio')
  await page.getByRole('navigation', { name: 'Menu in basso' }).getByRole('button', { name: 'Altro' }).click()
  await expect(page.getByRole('menuitem', { name: 'Impostazioni' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Tema: Chiaro' })).toBeVisible()
})
