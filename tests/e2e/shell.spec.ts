import { expect, test } from './fixtures'

test('list header buttons visible on mobile', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name !== 'mobile')
  void loggedInOwner
  await page.goto('/contatti')
  for (const name of ['Nuovo', 'Importa', 'Esporta']) await expect(page.getByRole('button', { name })).toBeVisible()
})

test('bottom bar shown on mobile, sidebar on desktop', async ({ page, loggedInOwner }, info) => {
  void loggedInOwner
  await page.goto('/contatti')
  const sidebar = page.getByRole('navigation', { name: 'Menu principale' })
  const bottomBar = page.getByRole('navigation', { name: 'Menu in basso' })
  if (info.project.name === 'mobile') {
    await expect(bottomBar).toBeVisible()
    await expect(sidebar).toBeHidden()
  } else {
    await expect(sidebar).toBeVisible()
    await expect(bottomBar).toBeHidden()
  }
})

test('dark theme toggle persists after reload', async ({ page, loggedInOwner }) => {
  void loggedInOwner
  await page.goto('/inizio')
  await page.getByRole('button', { name: 'Menu utente' }).click()
  await page.getByRole('menuitem', { name: 'Tema scuro' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/dark/)
})
