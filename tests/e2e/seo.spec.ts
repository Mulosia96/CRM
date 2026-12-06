import http from 'node:http'
import { expect, test } from './fixtures'
import { db } from './seed'

// Tappa 15: a site analysed for real on a local test site (the dev server runs with SEO_TEST_LOCAL=4599), the
// problems in order, the PDF, and the analysis from the company page.

const PORT = 4599
const page = (title: string, extra = '') =>
  `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${title}</title><meta name="description" content="Descrizione abbastanza lunga di ${title} per Google">
  <meta name="robots" content="noindex"></head><body><h1>${title}</h1>${extra}</body></html>`
const site: Record<string, { status?: number; body: string }> = {
  '/': { body: page('Officina Melis', '<a href="/servizi">Servizi</a> <a href="/vecchia">Vecchia</a>') },
  '/servizi': { body: page('Servizi') },
  '/vecchia': { status: 404, body: 'no' },
}

let server: http.Server | null = null
test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const r = site[(req.url ?? '/').split('?')[0]] ?? { status: 404, body: 'no' }
    res.writeHead(r.status ?? 200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(r.body)
  })
  // Desktop and phone may run at the same time: the second one uses the test site of the first.
  await new Promise<void>(ok =>
    server!
      .once('error', () => {
        server = null
        ok()
      })
      .listen(PORT, '127.0.0.1', () => ok()),
  )
})
test.afterAll(async () => {
  if (server) await new Promise(ok => server!.close(ok))
})

test('analisi di un sito: problemi in ordine, spiegazione, PDF; poi dalla scheda dell’azienda', async ({ page: p, loggedInOwner }, info) => {
  test.setTimeout(180_000)
  await p.goto('/seo')
  await expect(p.getByRole('heading', { name: 'Analisi SEO', level: 1 })).toBeVisible()
  await expect(p.getByText('Ancora nessun sito')).toBeVisible()
  await p.getByLabel('Indirizzo del sito').fill(`http://officina.test:${PORT}`)
  await p.getByRole('button', { name: 'Analizza il sito' }).click()
  await p.waitForURL(/\/seo\/[0-9a-f-]{36}$/)
  const sitePath = new URL(p.url()).pathname

  // The worker analyses it; the page reloads by itself.
  const problems = p.getByRole('heading', { name: /Da sistemare, in ordine di importanza/ })
  await expect(problems).toBeVisible({ timeout: 120_000 })
  const first = p.locator('section[aria-labelledby="seo-problems"] ol > li').first()
  await expect(first).toContainText(/Connessione sicura \(HTTPS\)|Visibile su Google|Pensato per il telefono/)
  await expect(p.getByText('Link rotti')).toBeVisible()
  await first.locator('summary').click()
  await expect(first.getByText('Come si risolve:')).toBeVisible()
  await expect(p.getByText(/^Analisi del .*: 2 pagine viste/)).toBeVisible()
  await p.screenshot({ path: `/tmp/claude-0/shots/seo-site-${info.project.name}.png`, fullPage: true })

  const pdf = await p.request.get(`${sitePath}/pdf`)
  expect(pdf.status()).toBe(200)
  expect(pdf.headers()['content-type']).toBe('application/pdf')
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-')

  await p.goto('/seo')
  await expect(p.getByRole('link', { name: 'officina.test' })).toBeVisible()

  // From the company page: the address of its site is already written.
  const [co] =
    await db()`insert into public.companies (account_id, name, website) values (${loggedInOwner.accountId}, 'Carrozzeria Melis', ${`http://carrozzeria.test:${PORT}`}) returning id`
  await p.goto(`/aziende/${co.id}`)
  if (info.project.name === 'mobile') await p.getByRole('tab', { name: 'Collegamenti' }).click()
  const box = p.getByRole('region', { name: 'Sito' })
  await expect(box.getByLabel('Indirizzo del sito')).toHaveValue(`http://carrozzeria.test:${PORT}`)
  await box.getByRole('button', { name: 'Analizza il sito' }).click()
  await p.waitForURL(/\/seo\/[0-9a-f-]{36}$/)
  await expect(p.getByRole('link', { name: 'Carrozzeria Melis' })).toBeVisible()
  await expect(p.getByRole('heading', { name: /Da sistemare/ })).toBeVisible({ timeout: 120_000 })
  await p.goto(`/aziende/${co.id}`)
  if (info.project.name === 'mobile') await p.getByRole('tab', { name: 'Collegamenti' }).click()
  await expect(p.getByRole('region', { name: 'Sito' }).getByRole('link', { name: 'carrozzeria.test' })).toBeVisible()
  await p.screenshot({ path: `/tmp/claude-0/shots/seo-company-${info.project.name}.png`, fullPage: true })
})
