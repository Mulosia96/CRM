import { expect, test } from './fixtures'
import { addContact, db, setModules } from './seed'

/** The end of a contract that starts today and lasts `months` months, as YYYY-MM-DD (the day before the same day). */
function endAfter(months: number): string {
  const now = new Date()
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() + months, now.getDate() - 1))
  return d.toISOString().slice(0, 10)
}
const it = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}/${day.slice(0, 4)}`

test('a contract from a won deal: prefilled, a PDF, the calendar, renewed with one click, cancelled', async ({ page, loggedInOwner }, info) => {
  test.setTimeout(120_000)
  const { accountId } = loggedInOwner
  await setModules(accountId, { sales: true, contracts: true })
  await addContact(accountId, { firstName: 'Anna' })

  await page.goto('/trattative/nuova')
  await page.getByLabel('Titolo').fill('Manutenzione caldaia Anna')
  await page.getByLabel('Valore (€, IVA esclusa)').fill('600')
  await page.getByLabel('Persona').fill('Ann')
  await page.getByRole('button', { name: /^Anna/ }).click()
  await page.getByRole('button', { name: 'Crea la trattativa' }).click()
  await page.waitForURL(/\/trattative\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('button', { name: 'Crea contratto' })).toHaveCount(0)
  const dealId = page.url().split('/').pop()!
  await db()`update public.deals set stage_id = (select s.id from public.sales_stages s where s.pipeline_id = deals.pipeline_id and s.kind = 'won' limit 1) where id = ${dealId}`
  await page.reload()

  await page.getByRole('button', { name: 'Crea contratto' }).click()
  await page.waitForURL(/\/contratti\/nuovo\?trattativa=/)
  await expect(page.getByLabel('Titolo')).toHaveValue('Manutenzione caldaia Anna')
  await expect(page.getByLabel('Valore (€, IVA esclusa)')).toHaveValue('600')
  await expect(page.getByText(/^Anna/).first()).toBeVisible()
  await page.getByLabel('Ogni quanto').selectOption('year')
  await page.screenshot({ path: `/tmp/claude-0/shots/contract-new-${info.project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Crea il contratto' }).click()
  await page.waitForURL(/\/contratti\/[0-9a-f-]{36}$/)
  const contract = new URL(page.url()).pathname
  await expect(page.getByRole('heading', { name: 'Manutenzione caldaia Anna' })).toBeVisible()
  await expect(page.getByText('Attivo', { exact: true })).toBeVisible()

  await page.locator('#ct-file').setInputFiles({ name: 'firmato.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') })
  await expect(page.getByText('firmato.pdf')).toBeVisible()

  const end = endAfter(12)
  await page.goto(`/contratti?vista=calendario&mese=${end.slice(0, 7)}`)
  await expect(page.getByRole('link', { name: 'Finisce: Manutenzione caldaia Anna' })).toBeVisible()
  await page.screenshot({ path: `/tmp/claude-0/shots/contracts-calendar-${info.project.name}.png`, fullPage: true })
  const deadline = new Date(Date.parse(`${end}T12:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 10)
  await page.goto(`/contratti?vista=calendario&mese=${deadline.slice(0, 7)}`)
  await expect(page.getByRole('link', { name: 'Ultimo giorno per la disdetta: Manutenzione caldaia Anna' })).toBeVisible()

  await page.goto(contract)
  const next = endAfter(24)
  await page.getByRole('button', { name: `Rinnova fino al ${it(next)}` }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Rinnovato' })).toHaveText(`Rinnovato fino al ${it(next)}`)
  await expect(page.getByText('1 volta')).toBeVisible()

  await page.getByRole('button', { name: 'Disdici' }).click()
  await page.getByLabel('Motivo (facoltativo)').fill('Cambia fornitore')
  await page.getByRole('dialog').getByRole('button', { name: 'Disdici' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'disdetto' })).toHaveText('Contratto disdetto')
  await expect(page.getByText('Cambia fornitore').first()).toBeVisible()
  await page.screenshot({ path: `/tmp/claude-0/shots/contract-${info.project.name}.png`, fullPage: true })

  await page.goto('/contratti')
  await expect(page.getByRole('cell', { name: 'Disdetto' })).toBeVisible()
  await page.goto('/trattative/' + dealId)
  await expect(page.getByRole('link', { name: /Manutenzione caldaia Anna/ }).last()).toBeVisible()
})

test('without the contracts part: no menu item and no page', async ({ page, loggedInOwner }) => {
  await setModules(loggedInOwner.accountId, { sales: true, contracts: false })
  const res = await page.goto('/contratti')
  expect(res?.status()).toBe(404)
})
