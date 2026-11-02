import { expect, login, test } from './fixtures'
import { addMembership, createAccount, createUser } from './seed'

test('owner sets 2 points per euro and a reward; the cash desk uses them', async ({ page, loggedInOwner }) => {
  void loggedInOwner // logs in the owner
  await page.goto('/impostazioni/fedelta')
  await page.getByLabel('Punti per ogni euro').fill('2')
  await expect(page.getByText('Una spesa di 12,50 € dà 25 punti')).toBeVisible()
  await page.getByRole('button', { name: 'Salva regole' }).click()
  await expect(page.getByText('Regole salvate')).toBeVisible()

  await page.getByLabel('Nome del nuovo premio').fill('Margherita')
  await page.getByLabel('Punti del nuovo premio').fill('60')
  await page.getByRole('button', { name: 'Aggiungi premio' }).click()
  await expect(page.getByLabel('Nome del premio Margherita')).toBeVisible()

  await page.goto('/fedelta/cassa')
  await page.getByRole('button', { name: 'Nuovo cliente' }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Anna')
  await page.getByLabel('Telefono').fill('333 111 2222')
  await page.getByRole('checkbox', { name: /Acconsente alla raccolta punti/ }).check()
  await page.getByRole('button', { name: 'Crea e iscrivi' }).click()
  await page.getByLabel('Importo speso').fill('20')
  await page.getByRole('button', { name: 'Registra acquisto' }).click()
  await expect(page.getByText('+40 punti')).toBeVisible()
  await expect(page.getByRole('button', { name: /Riscatta Margherita.*60 punti/ })).toBeVisible()
})

test('a collaborator sees the rules read-only', async ({ page }) => {
  const owner = await createUser()
  const { accountId } = await createAccount(owner.userId, 'Bottega')
  const collab = await createUser()
  await addMembership(accountId, collab.userId, 'collaboratore')
  await login(page, collab.email)
  await page.goto('/impostazioni/fedelta')
  await expect(page.getByLabel('Punti per ogni euro')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Salva regole' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Aggiungi premio' })).toHaveCount(0)
})
