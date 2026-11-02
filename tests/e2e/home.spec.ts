import { expect, test } from './fixtures'
import { addContact, addOrder, setModules } from './seed'

test('the home dashboard: figures, chart, things to do, period', async ({ page, loggedInOwner }) => {
  const { accountId } = loggedInOwner
  await setModules(accountId, { orders: true, loyalty: true })
  const anna = await addContact(accountId, { firstName: 'Anna' })
  await addOrder(accountId, { contactId: anna, totalCents: 2000 })
  await addOrder(accountId, { contactId: anna, totalCents: 5000, daysAgo: 100 })
  await addOrder(accountId, { contactId: anna, totalCents: 1500, status: 'pending' })
  await page.goto('/inizio')

  const sales = page.getByRole('group', { name: 'Vendite' })
  await expect(sales).toContainText(/20\s€/)
  await expect(page.getByRole('heading', { name: 'Da fare oggi' })).toBeVisible()
  await expect(page.getByRole('img', { name: /Vendite delle ultime 8 settimane/ })).toBeVisible()

  await page.getByRole('link', { name: 'Anno' }).click()
  await expect(page).toHaveURL(/periodo=anno/)
  await expect(page.getByRole('link', { name: 'Anno' })).toHaveAttribute('aria-current', 'true')
  await expect(sales).toContainText(/70\s€/)

  await page.getByRole('link', { name: /1 ordine da ritirare/ }).click()
  await expect(page).toHaveURL(/\/ordini\?stato=pending/)
})
