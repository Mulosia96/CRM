import { expect, login, test } from './fixtures'
import { addMembership, createUser } from './seed'

test('the owner creates a role, gives it to a person and changes the role of another', async ({ page, loggedInOwner, browser }, info) => {
  test.skip(info.project.name === 'mobile', 'the role grid is checked on desktop')
  const worker = await createUser()
  await addMembership(loggedInOwner.accountId, worker.userId, 'collaboratore')
  const colleague = await createUser()
  await addMembership(loggedInOwner.accountId, colleague.userId, 'collaboratore')

  await page.goto('/impostazioni/ruoli')
  await expect(page.getByRole('heading', { name: 'Ruoli e permessi' })).toBeVisible()
  await page.getByRole('button', { name: 'Nuovo ruolo' }).click()
  await page.getByLabel('Nome del ruolo').fill('Magazzino')
  await page.getByRole('checkbox', { name: 'Ordini: Creare e modificare' }).check()
  await expect(page.getByRole('checkbox', { name: 'Ordini: Vedere' })).toBeChecked()
  await page.getByRole('button', { name: 'Salva il ruolo' }).click()
  await expect(page.getByText('Ruolo salvato')).toBeVisible()
  await expect(page.getByRole('row', { name: /Magazzino/ })).toBeVisible()

  await page.goto('/impostazioni/utenti')
  await page.getByLabel(`Ruolo di ${worker.email}`).selectOption({ label: 'Magazzino' })
  await expect(page.getByText('Ruolo aggiornato')).toBeVisible()
  await page.getByLabel(`Ruolo di ${colleague.email}`).selectOption({ label: 'Cassa / banco' })
  await expect(page.getByText('Ruolo aggiornato')).toBeVisible()

  const other = await browser.newContext()
  const p2 = await other.newPage()
  await login(p2, worker.email)
  const menu = p2.getByRole('navigation', { name: 'Menu principale' })
  await expect(menu.getByRole('link', { name: 'Ordini' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Contatti' })).toHaveCount(0)
  await other.close()
})
