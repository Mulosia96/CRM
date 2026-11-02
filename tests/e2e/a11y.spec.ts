import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { addContact, addOrder, setModules, setTheme } from './seed'

/** WCAG 2 A and AA, as Review Focus 7 of the tappa 3 plan asks. */
async function violations(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
}

for (const theme of ['dark', 'light'] as const) {
  test(`the main pages have no accessibility violations, theme ${theme}`, async ({ page, loggedInOwner }) => {
    test.setTimeout(120_000)
    const { accountId, userId } = loggedInOwner
    await setModules(accountId, { orders: true, loyalty: true })
    await setTheme(userId, theme)
    const anna = await addContact(accountId, { firstName: 'Anna', phone: '+393451234567', city: 'Cagliari' })
    await addOrder(accountId, { contactId: anna, totalCents: 2500 })
    await addOrder(accountId, { contactId: anna, totalCents: 1200, status: 'pending' })

    for (const path of ['/inizio', '/contatti', `/contatti/${anna}`, '/ordini', '/fedelta/cassa', '/impostazioni', '/impostazioni/ruoli']) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await violations(page), path).toEqual([])
    }
  })

  test(`the sign-in page has no accessibility violations, theme ${theme}`, async ({ browser }) => {
    const context = await browser.newContext()
    await context.addInitScript(t => window.localStorage.setItem('theme', t), theme)
    const page = await context.newPage()
    await page.goto('/accedi')
    await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
    expect(await violations(page)).toEqual([])
    await context.close()
  })
}
