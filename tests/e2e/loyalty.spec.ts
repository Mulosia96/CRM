import { expect, test } from './fixtures'
import { addContact, addOrder, addReward } from './seed'

test('cash desk: new customer, purchase, points, reward', async ({ page, loggedInOwner }) => {
  await addReward(loggedInOwner.accountId, 'Bibita', 15)
  await page.goto('/fedelta/cassa')
  await page.getByRole('button', { name: 'Nuovo cliente' }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Giulia')
  await page.getByLabel('Telefono').fill('333 444 5555')
  await page.getByRole('checkbox', { name: /Acconsente alla raccolta punti/ }).check()
  await page.getByRole('button', { name: 'Crea e iscrivi' }).click()
  await expect(page.getByRole('heading', { name: 'Giulia' })).toBeVisible()

  await page.getByLabel('Importo speso').fill('20')
  await page.getByRole('button', { name: 'Registra acquisto' }).click()
  await expect(page.getByText('+20 punti')).toBeVisible()
  await expect(page.getByText('20 punti', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: /Riscatta Bibita/ }).click()
  await expect(page.getByText('5 punti', { exact: true })).toBeVisible()
})

test('cash desk finds an existing customer by phone written differently', async ({ page, loggedInOwner }) => {
  await addContact(loggedInOwner.accountId, { firstName: 'Marco', phone: '+393471112222' })
  await page.goto('/fedelta/cassa')
  await page.getByLabel('Telefono o nome').fill('347 111')
  await page.getByRole('button', { name: /Marco/ }).click()
  await expect(page.getByRole('heading', { name: 'Marco' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Iscrivi alla raccolta punti' })).toBeVisible()
})

test('orders page shows the period total', async ({ page, loggedInOwner }) => {
  await addOrder(loggedInOwner.accountId, { totalCents: 1250 })
  await addOrder(loggedInOwner.accountId, { totalCents: 750 })
  await page.goto('/ordini')
  await expect(page.getByText(/Totale completati.*20,00\s€/)).toBeVisible()
})

test('owner corrects points with a note; the movement appears in the history', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'the person page box is the same on phones; one run is enough')
  const id = await addContact(loggedInOwner.accountId, { firstName: 'Lucia' })
  page.on('dialog', d => void d.accept())
  await page.goto(`/contatti/${id}`)
  await page.getByRole('button', { name: 'Iscrivi alla raccolta punti' }).click()
  await page.getByRole('button', { name: 'Correggi punti' }).click()
  await page.getByLabel('Punti da aggiungere o togliere').fill('10')
  await page.getByLabel('Motivo').fill('Regalo di benvenuto a mano')
  await page.getByRole('button', { name: 'Salva correzione' }).click()
  await expect(page.getByText('Correzione: Regalo di benvenuto a mano').first()).toBeVisible()
  await expect(page.getByTestId('loyalty-points')).toHaveText('10 punti')
})
