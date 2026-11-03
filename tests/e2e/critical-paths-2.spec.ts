import { expect, login, test } from './fixtures'
import { addContact, addMembership, addOrder, addReward, createAccount, createUser, enrollContact, setCardBirthday, setModules, setProgram } from './seed'

const romeMonth = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', month: 'numeric' }).format(new Date()))

test('1. turn on loyalty, set the rules, "Fedeltà" appears in the menu', async ({ page, loggedInOwner }, info) => {
  await setModules(loggedInOwner.accountId, { loyalty: false })
  await page.goto('/impostazioni/parti')
  await page.getByRole('switch', { name: 'Fedeltà' }).click()
  await expect(page.getByRole('switch', { name: 'Fedeltà' })).toBeChecked()
  await page.goto('/impostazioni/fedelta')
  await page.getByLabel('Punti per ogni euro').fill('2')
  await page.getByRole('button', { name: 'Salva regole' }).click()
  await expect(page.getByText('Regole salvate')).toBeVisible()
  await page.goto('/inizio')
  if (info.project.name === 'mobile') {
    await page.getByRole('navigation', { name: 'Menu in basso' }).getByRole('button', { name: 'Altro' }).click()
    await expect(page.getByRole('menuitem', { name: 'Fedeltà' })).toBeVisible()
  } else {
    await expect(page.getByRole('link', { name: 'Fedeltà' }).first()).toBeVisible()
  }
})

test('2. cash desk on the phone: new customer, purchase, reward, birthday gift', async ({ page, loggedInOwner }) => {
  const a = loggedInOwner.accountId
  await addReward(a, 'Bibita', 15)
  const dolce = await addReward(a, 'Dolce', 40)
  await setProgram(a, { birthday: { rewardId: dolce, minDaysSinceSet: 30 } })
  const elena = await addContact(a, { firstName: 'Elena', phone: '+393401234567' })
  await enrollContact(a, elena)
  await setCardBirthday(elena, { day: 1, month: romeMonth(), setDaysAgo: 60 })

  await page.goto('/fedelta/cassa')
  await page.getByRole('button', { name: 'Nuovo cliente' }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Giulia')
  await page.getByLabel('Telefono').fill('333 444 5555')
  await page.getByRole('checkbox', { name: /Acconsente alla raccolta punti/ }).check()
  await page.getByRole('button', { name: 'Crea e iscrivi' }).click()
  await page.getByLabel('Importo speso').fill('20,00')
  await page.getByRole('button', { name: 'Registra acquisto' }).click()
  await expect(page.getByText('+20 punti')).toBeVisible()
  await page.getByRole('button', { name: /Riscatta Bibita/ }).click()
  await expect(page.getByText('5 punti', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Cambia cliente' }).click()
  await page.getByLabel('Telefono o nome').fill('340 123')
  await page.getByRole('button', { name: /Elena/ }).click()
  await expect(page.getByText('Regalo di compleanno disponibile!')).toBeVisible()
  await page.getByRole('button', { name: 'Regalo di compleanno' }).click()
  await expect(page.getByText('Regalo di compleanno: Dolce')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Regalo di compleanno' })).toHaveCount(0)
})

test('3. site key: an order from the API reaches the CRM; a revoked key gets 401', async ({ page, loggedInOwner }) => {
  void loggedInOwner // logs in the owner
  await page.goto('/impostazioni/siti')
  await page.getByLabel('Nome della chiave').fill('Sito pizzeria')
  await page.getByRole('button', { name: 'Nuova chiave' }).click()
  // The full key is only in the "new key" box; the list below shows prefixes ending in "…".
  const key = (await page.getByRole('status').filter({ hasText: 'Ecco la nuova chiave' }).locator('code').textContent())!.trim()
  const order = {
    externalId: 'web-1',
    person: { name: 'Giada Rossi', email: 'giada@example.com' },
    status: 'completed',
    lines: [{ name: 'Margherita', quantity: 2, unitPriceCents: 750 }],
  }
  const created = await page.request.post('/api/v1/orders', { headers: { Authorization: `Bearer ${key}` }, data: order })
  expect(created.status()).toBe(201)

  await page.goto('/ordini')
  await expect(page.getByText('Giada Rossi')).toBeVisible()
  await expect(page.getByText(/Totale completati.*15,00\s€/)).toBeVisible()

  await page.goto('/impostazioni/siti')
  page.on('dialog', d => void d.accept())
  await page.getByRole('button', { name: 'Revoca' }).click()
  await expect(page.getByText(/revocata il/)).toBeVisible()
  const refused = await page.request.post('/api/v1/orders', { headers: { Authorization: `Bearer ${key}` }, data: { ...order, externalId: 'web-2' } })
  expect(refused.status()).toBe(401)
})

test('4. filter "Livello fedeltà è VIP", save as segment, export', async ({ page, loggedInOwner }) => {
  const a = loggedInOwner.accountId
  const vip = await addContact(a, { firstName: 'Vittoria' })
  await enrollContact(a, vip)
  await addOrder(a, { contactId: vip, totalCents: 70_000 })
  const small = await addContact(a, { firstName: 'Piero' })
  await enrollContact(a, small)
  await addOrder(a, { contactId: small, totalCents: 1_000 })

  await page.goto('/contatti')
  await page.getByRole('button', { name: 'Filtri' }).click()
  await page.getByRole('button', { name: 'Condizione', exact: true }).click()
  await page.getByLabel('Campo').first().selectOption({ label: 'Livello fedeltà' })
  await page.getByLabel('Valore').first().selectOption({ label: 'VIP' })
  await page.getByRole('button', { name: 'Applica' }).click()
  await page.waitForURL(/filtro=/)
  await expect(page.getByRole('link', { name: 'Vittoria' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Piero' })).toBeHidden()
  await page.getByLabel('Nome del segmento').fill('Clienti VIP')
  await page.getByRole('button', { name: 'Salva come segmento' }).click()
  await expect(page.getByText('Segmento salvato')).toBeVisible()
  await page.getByRole('button', { name: 'Esporta' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'CSV' }).click()
  expect((await download).suggestedFilename()).toMatch(/^contatti-\d{4}-\d{2}-\d{2}\.csv$/)
})

test('5. a collaborator uses the cash desk but cannot correct points nor create keys', async ({ page }) => {
  const owner = await createUser()
  const { accountId } = await createAccount(owner.userId, 'Bottega')
  const ugo = await addContact(accountId, { firstName: 'Ugo', phone: '+393471234567' })
  await enrollContact(accountId, ugo)
  const collab = await createUser()
  await addMembership(accountId, collab.userId, 'collaboratore')
  await login(page, collab.email)

  await page.goto('/fedelta/cassa')
  await page.getByLabel('Telefono o nome').fill('347 123')
  await page.getByRole('button', { name: /Ugo/ }).click()
  await page.getByLabel('Importo speso').fill('10')
  await page.getByRole('button', { name: 'Registra acquisto' }).click()
  await expect(page.getByText('+10 punti')).toBeVisible()

  await page.goto(`/contatti/${ugo}`)
  await expect(page.getByTestId('loyalty-points')).toHaveText('10 punti')
  await expect(page.getByRole('button', { name: 'Correggi punti' })).toHaveCount(0)

  await page.goto('/impostazioni/siti')
  await expect(page.getByText(/per crearla il tuo ruolo deve poter modificare siti, ordini e cassa/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nuova chiave' })).toHaveCount(0)
})
