import { expect, test } from './fixtures'
import { addContact, addEvent, addOrder, db, setModules } from './seed'

// Report a 360° (plan tappa 12): "Report pronti" opens a template filled with the data, "Tienila" keeps it;
// "Vedi i numeri" of an event; a question on a new source becomes a report.

test('Report pronti: a template opens filled in, then it is kept among the dashboards', async ({ page, loggedInOwner }) => {
  test.setTimeout(90_000)
  const { accountId } = loggedInOwner
  await setModules(accountId, { orders: true })
  const anna = await addContact(accountId, { firstName: 'Anna', city: 'Cagliari' })
  const order = await addOrder(accountId, { contactId: anna, totalCents: 900 })
  await db()`insert into public.order_lines (order_id, account_id, name, quantity, unit_price_cents)
    values (${order}, ${accountId}, 'Caffè', 3, 150), (${order}, ${accountId}, 'Torta', 1, 450)`

  await page.goto('/report')
  await page.getByRole('button', { name: 'Tutti i report pronti' }).click()
  await expect(page.getByRole('heading', { name: 'Report pronti', level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Team' })).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: 'Prodotti', exact: true }).click()
  await expect(page.getByText('Carico…')).toHaveCount(0, { timeout: 30_000 })
  const best = page.getByRole('listitem', { name: 'I 10 prodotti più venduti' })
  await expect(best.getByText('Caffè').first()).toBeVisible()
  const pairs = page.getByRole('listitem', { name: 'Prodotti comprati insieme' })
  await expect(pairs.getByText('Caffè + Torta').first()).toBeVisible()
  expect((await db()`select count(*)::int as n from public.dashboards where account_id = ${accountId} and kind = 'custom'`)[0].n).toBe(0)

  await page.getByRole('button', { name: 'Tienila tra le dashboard' }).click()
  await page.waitForURL('**/report/dashboard/**')
  await expect(page.getByRole('heading', { name: 'Prodotti', level: 1 })).toBeVisible()
})

test('"Vedi i numeri" of an event opens the events report of that event only', async ({ page, loggedInOwner }) => {
  test.setTimeout(90_000)
  const { accountId } = loggedInOwner
  await setModules(accountId, { campaigns: true, events: true })
  const fiera = await addEvent(accountId, 'Fiera di Natale')
  await addEvent(accountId, 'Serata')
  const anna = await addContact(accountId, { firstName: 'Anna' })
  await db()`insert into public.event_people (account_id, event_id, contact_id, status) values (${accountId}, ${fiera}, ${anna}, 'present')`

  await page.goto(`/eventi/${fiera}`)
  await page.getByRole('button', { name: 'Vedi i numeri: Fiera di Natale' }).click()
  await expect(page.getByRole('heading', { name: 'Eventi: Fiera di Natale', level: 1 })).toBeVisible()
  await expect(page.getByText('Carico…')).toHaveCount(0, { timeout: 30_000 })
  const byEvent = page.getByRole('listitem', { name: 'Presenza per evento' })
  await expect(byEvent.getByText('Fiera di Natale').first()).toBeVisible()
  await expect(byEvent.getByText('Serata')).toHaveCount(0)
})

test('a question on the team tasks becomes a report', async ({ page, loggedInOwner }) => {
  await db()`insert into public.tasks (account_id, title, due_on) values (${loggedInOwner.accountId}, 'Richiamare Anna', current_date - 2)`
  await page.goto('/report/nuovo')
  await page.getByLabel('Chiedi un report a parole').fill('attività in ritardo per persona')
  await page.getByRole('button', { name: 'Chiedi', exact: true }).click()
  await expect(page.getByText('Ho capito:')).toBeVisible()
  await expect(page.getByRole('radio', { name: /Attività del team/ })).toBeChecked()
})
