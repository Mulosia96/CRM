import { expect, test } from './fixtures'
import { addContactWithEmail, setReplyTo } from './seed'

const MAILPIT = 'http://127.0.0.1:54324'

type MailpitMessage = { ID: string; Subject: string; ReplyTo: { Address: string }[] }

async function findBySubject(subject: string): Promise<MailpitMessage | undefined> {
  const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"${subject}"`)}`).then(x => x.json())
  return (r.messages ?? [])[0]
}

test('"Scrivi un\'email" from the contact page: it leaves, it arrives, the answer goes to the business', async ({ page, loggedInOwner }, info) => {
  test.skip(info.project.name === 'mobile', 'one run is enough for the sending')
  test.setTimeout(90_000)
  const { accountId } = loggedInOwner
  const run = Date.now()
  await setReplyTo(accountId, 'info@pizzeria.example.it')
  const id = await addContactWithEmail(accountId, 'Anna', `anna-${run}@example.com`)

  await page.goto(`/contatti/${id}`)
  await page.getByRole('button', { name: 'Scrivi un’email' }).click()
  const dialog = page.getByRole('dialog', { name: 'Scrivi un’email' })
  await dialog.getByLabel('Oggetto').fill(`La sua prenotazione ${run}`)
  await dialog.getByLabel('Messaggio').fill('Buongiorno Anna,\nle confermiamo il tavolo per sabato.')
  await dialog.getByRole('button', { name: 'Invia' }).click()
  await expect(dialog.getByRole('status')).toHaveText('Email in partenza.')

  await expect.poll(() => findBySubject(`La sua prenotazione ${run}`), { timeout: 40_000 }).toBeTruthy()
  const message = (await findBySubject(`La sua prenotazione ${run}`))!
  const full = await fetch(`${MAILPIT}/api/v1/message/${message.ID}`).then(x => x.json())
  expect(full.ReplyTo.map((a: { Address: string }) => a.Address)).toEqual(['info@pizzeria.example.it'])
  expect(full.Text).toContain('le confermiamo il tavolo per sabato.')
})
