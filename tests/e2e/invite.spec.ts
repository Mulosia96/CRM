import { randomUUID } from 'node:crypto'
import { expect, test } from './fixtures'
import { TEST_PASSWORD } from './seed'

const MAILPIT = 'http://127.0.0.1:54324'

/** Link inside the newest email sent to `to` by the local Supabase (Mailpit). */
async function linkFromEmail(to: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`).then(r => r.json())
    const id = search.messages?.[0]?.ID
    if (id) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${id}`).then(r => r.json())
      const href = /href="([^"]+)"/.exec(message.HTML ?? '')?.[1]
      if (href) return href.replace(/&amp;/g, '&')
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error(`no email for ${to}`)
}

test('#3 a person invited without an account sets a password and gets in', async ({ page, browser, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'one run is enough for the email flow')
  void loggedInOwner
  const email = `invitato-${randomUUID()}@test.local`
  await page.goto('/impostazioni/utenti')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Invita' }).click()
  await expect(page.getByText('Invito mandato')).toBeVisible()

  const link = await linkFromEmail(email)
  const guest = await browser.newPage()
  await guest.goto(link)
  await guest.waitForURL('**/password/nuova')
  await guest.getByLabel('Nuova password').fill(TEST_PASSWORD)
  await guest.getByRole('button', { name: 'Salva la password' }).click()
  await guest.waitForURL('**/inizio')
  await expect(guest.getByText('Pizzeria di prova').first()).toBeVisible()
  await guest.close()
})
