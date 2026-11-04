import { expect, test } from './fixtures'
import { setModules } from './seed'

test('an event: created, a person added at the stand, then marked present', async ({ page, loggedInOwner }) => {
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true, events: true })

  await page.goto('/eventi')
  await page.getByRole('button', { name: 'Nuovo evento' }).click()
  await page.getByLabel('Nome').fill('Fiera di Cagliari')
  await page.getByLabel('Evento dal vivo (fiera, serata…)').check()
  await page.getByLabel('Inizio').fill('2026-12-05')
  await page.getByLabel('Fine').fill('2026-12-07')
  await page.getByLabel('Luogo').fill('Cagliari')
  await page.getByRole('button', { name: 'Crea l’evento' }).click()
  await expect(page.getByRole('heading', { name: 'Fiera di Cagliari' })).toBeVisible({ timeout: 20_000 })

  const add = page.getByRole('form', { name: 'Aggiungi persona' })
  await add.getByLabel('Nome e cognome').fill('Anna Rossi')
  await add.getByLabel('Telefono').fill('333 765 4321')
  await add.getByRole('button', { name: 'Aggiungi persona' }).click()
  await expect(add.getByRole('status')).toHaveText('Anna Rossi è tra gli iscritti.')

  const people = page.getByRole('list', { name: 'Persone dell’evento' })
  await expect(people.getByRole('link', { name: 'Anna Rossi' })).toBeVisible()
  const present = page.getByRole('group', { name: 'Presenti' })
  await expect(present).toContainText('0')
  await people.getByRole('group', { name: 'Stato di Anna Rossi' }).getByRole('button', { name: 'Presente' }).click()
  await expect(people.getByRole('button', { name: 'Presente' })).toHaveAttribute('aria-pressed', 'true')
  await expect(present).toContainText('1')
})
