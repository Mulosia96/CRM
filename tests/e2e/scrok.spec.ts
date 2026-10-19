import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from './fixtures'
import { addSiteKey } from './seed'

// The Scrok demo site lives next to the CRM; elsewhere (CI, other PCs) the test is skipped.
const SCROK_DIR = process.env.SCROK_DIR ?? path.resolve(process.cwd(), '..', 'Sito web Sckrok')
const PORT = 5181
const SCROK = `http://localhost:${PORT}`

async function startScrok(key: string): Promise<{ child: ChildProcess; dataDir: string }> {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scrok-e2e-'))
  const child = spawn(process.execPath, ['server.js'], {
    cwd: SCROK_DIR,
    env: { ...process.env, PORT: String(PORT), CRM_URL: 'http://localhost:3000', CRM_SITE_KEY: key, SCROK_DATA_DIR: dataDir },
    stdio: 'ignore',
  })
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${SCROK}/api/info`)).ok) return { child, dataDir }
    } catch {
      /* not up yet */
    }
    await new Promise(r => setTimeout(r, 200))
  }
  child.kill()
  throw new Error('Scrok did not start')
}

test('an order from Scrok with the points card ends up in the CRM with its points', async ({ page, loggedInOwner }, info) => {
  test.skip(!fs.existsSync(path.join(SCROK_DIR, 'server.js')), 'Scrok is not on this computer')
  test.skip(info.project.name === 'mobile', 'one run is enough: the CRM side is checked on desktop')
  const key = await addSiteKey(loggedInOwner.accountId)
  const scrok = await startScrok(key)
  try {
    await page.goto(`${SCROK}/`)
    await page
      .getByRole('button', { name: 'Aggiungi Margherita all’ordine' })
      .or(page.getByRole('button', { name: "Aggiungi Margherita all'ordine" }))
      .first()
      .click()
    await page.locator('#cartfab').click()
    await page.getByRole('button', { name: 'Scegli quando ritirare' }).click()
    await page.getByLabel('Nome', { exact: true }).fill('Anna Scrok')
    await page.getByLabel('Telefono').fill('345 123 4567')
    await page.getByLabel(/Raccogli i morsi con questo numero/).check()
    await page.getByRole('button', { name: 'Conferma ordine' }).click()
    await expect(page.locator('#ticket-number')).toHaveText(/\d+/)

    await page.goto(`${SCROK}/ordini.html`)
    await page.getByRole('button', { name: 'Inizia a preparare' }).click()
    await page.getByRole('button', { name: 'Segna come pronto' }).click()
    await page.getByRole('button', { name: /Consegnato al cliente \(\+7 morsi\)/ }).click()
    await expect(page.getByRole('button', { name: /Consegnato al cliente/ })).toHaveCount(0)

    await page.goto('/contatti')
    await page.getByRole('link', { name: /Anna/ }).first().click()
    await expect(page.getByTestId('loyalty-points')).toHaveText('7 punti')
    await expect(page.getByText('7,50 €').first()).toBeVisible()
  } finally {
    scrok.child.kill()
    fs.rmSync(scrok.dataDir, { recursive: true, force: true })
  }
})
