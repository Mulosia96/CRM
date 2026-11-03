import { expect, test } from './fixtures'
import { addContact, addList, grantEmailConsent, setModules } from './seed'

test('from the page of a person with consent, subscribe them to a list', async ({ page, loggedInOwner }, info) => {
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  const anna = await addContact(accountId, { firstName: 'Anna' })
  await grantEmailConsent(accountId, anna)
  await addList(accountId, 'Newsletter')

  await page.goto(`/contatti/${anna}`)
  if (info.project.name === 'mobile') await page.getByRole('tab', { name: 'Collegamenti' }).click()
  const box = page.getByRole('region', { name: 'Mailing list' })
  await box.getByRole('button', { name: 'Iscrivi a Newsletter' }).click()
  await expect(box.getByText('Iscritto')).toBeVisible()
})

test('select two people and subscribe them to a list; the list shows them', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'selecting rows is a computer task')
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  for (const name of ['Anna', 'Bruno']) await grantEmailConsent(accountId, await addContact(accountId, { firstName: name }))
  const list = await addList(accountId, 'Offerte')

  await page.goto('/contatti')
  await page.waitForLoadState('networkidle')
  const rows = page.getByRole('checkbox', { name: 'Seleziona riga' })
  await rows.nth(0).check()
  await rows.nth(1).check()
  await page.getByRole('button', { name: 'Iscrivi a una lista' }).click()
  await page.getByLabel('Lista').selectOption({ label: 'Offerte' })
  await page.getByRole('button', { name: 'Iscrivi', exact: true }).click()
  await expect(page.getByText('2 persone iscritte')).toBeVisible()

  await page.goto(`/liste/${list}`)
  await expect(page.getByRole('heading', { name: 'Offerte' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Iscritti' })).toContainText('2')
})

test('create a list from a segment', async ({ page, loggedInOwner }) => {
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  await page.goto('/liste')
  await page.getByRole('button', { name: 'Nuova lista' }).click()
  await page.getByLabel('Nome della lista').fill('Clienti VIP')
  await page.getByRole('button', { name: 'Crea la lista' }).click()
  await expect(page.getByRole('heading', { name: 'Clienti VIP' })).toBeVisible()
})
