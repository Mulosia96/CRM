import { signToken } from '@/features/email/tokens'
import { expect, test } from './fixtures'
import { addContact, addList, addSentCampaignEmail, grantEmailConsent, subscribe, subscriptionStatus } from './seed'

test('from the link in the email a person leaves one list and keeps the other', async ({ browser, loggedInOwner }) => {
  const { accountId } = loggedInOwner
  const anna = await addContact(accountId, { firstName: 'Anna' })
  await grantEmailConsent(accountId, anna)
  const newsletter = await addList(accountId, 'Newsletter')
  const offerte = await addList(accountId, 'Offerte')
  await subscribe(accountId, newsletter, anna)
  await subscribe(accountId, offerte, anna)
  const message = await addSentCampaignEmail(accountId, anna, 'anna@example.com', [newsletter])

  // The person who received the email is not signed in to the CRM.
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(`/disiscrizione/${signToken({ m: message, p: 'u' })}`)
  await expect(page.getByRole('heading', { name: 'Le email di Pizzeria di prova' })).toBeVisible()
  await page.getByRole('checkbox', { name: 'Newsletter' }).uncheck()
  await page.getByRole('button', { name: 'Salva le mie scelte' }).click()
  await expect(page.getByRole('status')).toHaveText('Fatto: non riceverai più queste email.')
  expect(await subscriptionStatus(newsletter, anna)).toBe('unsubscribed')
  expect(await subscriptionStatus(offerte, anna)).toBe('subscribed')
  await context.close()
})

test('a link that is not valid says so', async ({ page }) => {
  await page.goto('/disiscrizione/non-valido')
  await expect(page.getByRole('heading', { name: 'Link non valido' })).toBeVisible()
})
