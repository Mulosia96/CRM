import { expect, test } from './fixtures'
import { addCampaignWithResults, addContactWithEmail, setModules } from './seed'

test('the results of a sent campaign: clicks before opens, the people behind a number, a segment and the file for Excel', async ({
  page,
  loggedInOwner,
}, info) => {
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true })
  const people = [
    { name: 'Anna', clicked: true },
    { name: 'Bruno', opened: true },
    { name: 'Carla', status: 'bounced' as const },
    { name: 'Dora', clicked: true },
  ]
  const recipients = []
  for (const p of people) {
    const email = `${p.name.toLowerCase()}@example.com`
    recipients.push({ ...p, email, contactId: await addContactWithEmail(accountId, p.name, email) })
  }
  const id = await addCampaignWithResults(accountId, 'Promo di ottobre', recipients)

  await page.goto(`/campagne/${id}`)
  const results = page.getByRole('region', { name: 'Risultati della campagna' })
  const cards = results.getByRole('group')
  await expect(cards.nth(0)).toHaveAccessibleName('Clic')
  await expect(cards.nth(0)).toContainText('2')
  await expect(cards.nth(1)).toHaveAccessibleName('Aperture')
  await expect(page.getByText(/Le aperture sono indicative/)).toBeVisible()

  const clicked = page.getByRole('list', { name: 'Hanno cliccato' })
  await expect(clicked.getByRole('link')).toHaveText(['Anna', 'Dora'])
  await page.getByRole('link', { name: 'Rimbalzate' }).click()
  await expect(page.getByRole('list', { name: 'Rimbalzate' }).getByRole('link')).toHaveText(['Carla'])

  if (info.project.name !== 'mobile') {
    await page.getByRole('button', { name: 'Crea un segmento con queste persone' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Segmento creato' })).toBeVisible()
  }

  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Scarica i destinatari' }).click()
  const file = await (await download).createReadStream()
  let csv = ''
  for await (const chunk of file) csv += chunk.toString()
  expect(csv.split('\r\n')[0]).toBe('﻿Nome;Email;Esito')
  expect(csv).toContain('Anna;anna@example.com;Cliccata')
})
