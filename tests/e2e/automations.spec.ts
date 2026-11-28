import { expect, login, test } from './fixtures'
import { addBirthdayAutomation, addContactWithEmail, addMemberWithCustomRole, createUser, grantEmailConsent, setBirthDate, setModules } from './seed'

/** Today in Rome, as the CRM counts birthdays. */
const romeToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })

test('a role without "send" prepares an automation but does not switch it on; the owner does, from the summary', async ({
  page,
  browser,
  loggedInOwner,
}, info) => {
  test.skip(info.project.name === 'mobile', 'checked on the computer')
  test.setTimeout(120_000)
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  const anna = await addContactWithEmail(accountId, 'Anna', `anna-${Date.now()}@example.com`)
  await grantEmailConsent(accountId, anna)
  await setBirthDate(anna, `1990-${romeToday().slice(5)}`)
  const bruno = await addContactWithEmail(accountId, 'Bruno', `bruno-${Date.now()}@example.com`)
  await setBirthDate(bruno, `1985-${romeToday().slice(5)}`)
  const { id } = await addBirthdayAutomation(accountId)

  // The helper sees and edits, but has no button to switch on and cannot open the summary.
  const helper = await createUser()
  await addMemberWithCustomRole(accountId, helper.userId, 'Prepara le email', { automations: ['view', 'edit'], campaigns: ['view'] })
  const context = await browser.newContext()
  const other = await context.newPage()
  await login(other, helper.email)
  await other.goto(`/automazioni/${id}`)
  await expect(other.getByRole('heading', { name: 'I passi' })).toBeVisible({ timeout: 30_000 })
  await expect(other.getByRole('button', { name: 'Salva le modifiche' })).toBeVisible()
  await expect(other.getByRole('button', { name: 'Accendi', exact: true })).toHaveCount(0)
  await other.goto(`/automazioni/${id}/accendi`)
  await expect(other.getByRole('heading', { name: 'Prima di accenderla' })).toHaveCount(0)
  await context.close()

  // The owner: the summary counts Anna (consent) and leaves out Bruno (no consent), then switches on.
  await page.goto(`/automazioni/${id}`)
  await page.getByRole('button', { name: 'Accendi', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Prima di accenderla' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Oggi entrerebbero 1 persona.')).toBeVisible()
  await expect(page.getByText('1 esclusa: senza consenso alle email')).toBeVisible()
  await page.getByRole('button', { name: 'Accendi l’automazione' }).click()
  await expect(page.getByRole('button', { name: 'Metti in pausa' })).toBeVisible()
})
