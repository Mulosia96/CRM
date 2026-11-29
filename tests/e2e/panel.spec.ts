import AxeBuilder from '@axe-core/playwright'
import { expect, test } from './fixtures'
import { db } from './seed'

test('a normal user gets a 404 on the panel', async ({ page, loggedInOwner }) => {
  void loggedInOwner
  const res = await page.goto('/pannello')
  expect(res?.status()).toBe(404)
})

test('Simone sees the accounts, opens one and gives free months', async ({ page, loggedInOwner }) => {
  await db()`insert into public.platform_admins (user_id) values (${loggedInOwner.userId})`
  await page.goto('/pannello')
  await expect(page.getByRole('heading', { level: 1, name: 'Account' })).toBeVisible()
  await page.getByRole('link', { name: 'Pizzeria di prova' }).first().click()
  await page.waitForURL('**/pannello/account/**')
  await page.getByLabel('Mesi gratis da oggi (0 li toglie)').fill('2')
  await page.getByRole('button', { name: 'Salva', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Mesi gratis salvati')
  const [s] = await db()`select free_until from public.subscriptions where account_id = ${loggedInOwner.accountId}`
  expect(s.free_until).not.toBeNull()
  for (const path of ['/pannello', `/pannello/account/${loggedInOwner.accountId}`, '/pannello/nuovo', '/pannello/piani', '/pannello/avvisi']) {
    await page.goto(path)
    const r = await new AxeBuilder({ page }).analyze()
    expect(r.violations.map(v => `${path}: ${v.id}`)).toEqual([])
  }
})
