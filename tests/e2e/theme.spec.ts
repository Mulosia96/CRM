import { expect, login, test } from './fixtures'

test('the theme chosen is saved in the profile and follows the user to another browser', async ({ page, loggedInOwner, browser }, info) => {
  test.skip(info.project.name === 'mobile', 'the selector is in the side menu; one run is enough')
  await page.goto('/inizio')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: 'Chiaro', exact: true }).click()
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  await page.waitForTimeout(500) // the save runs after the click

  // A new browser context has an empty localStorage: the theme comes from the profile.
  const other = await browser.newContext({ colorScheme: 'dark' })
  const page2 = await other.newPage()
  await login(page2, loggedInOwner.email)
  await expect(page2.locator('html')).not.toHaveClass(/dark/)
  await expect(page2.getByRole('button', { name: 'Chiaro', exact: true })).toHaveAttribute('aria-pressed', 'true')

  // "Automatico" follows the system, here dark.
  await page2.getByRole('button', { name: 'Automatico', exact: true }).click()
  await expect(page2.locator('html')).toHaveClass(/dark/)
  await other.close()
})
