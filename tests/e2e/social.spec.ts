import { expect, test } from './fixtures'
import { db } from './seed'

// Tappa 16: a post with a photo, the calendar with drag and "Annulla", "Da pubblicare" with "Copia" and
// "Segna pubblicato", a post prepared from an occasion.

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

test('a post with a photo: scheduled, moved in the calendar and back, published from "Da pubblicare"', async ({ page, context, loggedInOwner }, info) => {
  test.setTimeout(120_000)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { accountId } = loggedInOwner

  await page.goto('/social/nuovo?giorno=2027-02-10')
  await page.getByLabel('Titolo (lo vedi solo tu)').fill('Saldi di febbraio')
  await page.getByRole('checkbox', { name: 'Facebook' }).check()
  await page.getByRole('checkbox', { name: 'Instagram' }).check()
  await page.getByLabel('Testo', { exact: true }).fill('Saldi su tutto il negozio, fino a sabato! #saldi')
  await page.locator('#sp-files').setInputFiles({ name: 'vetrina.png', mimeType: 'image/png', buffer: PNG })
  await expect(page.getByRole('list', { name: 'Foto e video del post' }).getByRole('listitem')).toHaveCount(1)
  await page.getByLabel('Giorno e ora').fill('2027-02-10T10:00')
  await page.screenshot({ path: `/tmp/claude-0/shots/social-editor-${info.project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Programma' }).click()
  await page.waitForURL(/\/social\/[0-9a-f-]{36}$/)
  const postId = page.url().split('/').pop()!
  await expect(page.getByRole('heading', { name: 'Saldi di febbraio' })).toBeVisible()
  await expect(page.getByText('Programmato').first()).toBeVisible()
  const [media] = await db()`select count(*)::int as n from public.social_post_media where post_id = ${postId}`
  expect(media.n).toBe(1)

  // The calendar: drag to another day, then "Annulla".
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/social?mese=2027-02')
  const post = page.getByRole('link', { name: /Saldi di febbraio/ })
  await expect(page.locator('li[data-day="2027-02-10"]').getByRole('link', { name: /Saldi di febbraio/ })).toBeVisible()
  await page.screenshot({ path: `/tmp/claude-0/shots/social-calendar-${info.project.name}.png`, fullPage: true })
  await post.dragTo(page.locator('li[data-day="2027-02-12"]'))
  await expect(page.getByText('“Saldi di febbraio” spostato.')).toBeVisible()
  await expect.poll(async () => (await db()`select to_char(scheduled_at at time zone 'Europe/Rome', 'YYYY-MM-DD HH24:MI') as d from public.social_posts where id = ${postId}`)[0].d).toBe('2027-02-12 10:00')
  await page.getByRole('button', { name: 'Annulla' }).click()
  await expect.poll(async () => (await db()`select to_char(scheduled_at at time zone 'Europe/Rome', 'YYYY-MM-DD HH24:MI') as d from public.social_posts where id = ${postId}`)[0].d).toBe('2027-02-10 10:00')

  // Its time has come.
  await db()`update public.social_posts set scheduled_at = now() - interval '1 hour' where id = ${postId} and account_id = ${accountId}`
  await page.goto('/social/da-pubblicare')
  await expect(page.getByRole('heading', { name: 'Saldi di febbraio' })).toBeVisible()
  await page.getByRole('region', { name: 'Instagram' }).getByRole('button', { name: /Copia/ }).click()
  await expect(page.getByRole('region', { name: 'Instagram' }).getByRole('button', { name: /Copiato/ })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Saldi su tutto il negozio, fino a sabato! #saldi')
  await expect(page.getByRole('button', { name: 'Scarica il file' })).toBeVisible()
  await page.screenshot({ path: `/tmp/claude-0/shots/social-due-${info.project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Segna pubblicato' }).click()
  await page.getByLabel('Link su Instagram (facoltativo)').fill('https://www.instagram.com/p/abc/')
  await page.getByRole('dialog').getByRole('button', { name: 'Segna pubblicato' }).click()
  await expect(page.getByText('Niente da pubblicare adesso')).toBeVisible()
  const [row] = await db()`select status, published_urls from public.social_posts where id = ${postId}`
  expect(row).toMatchObject({ status: 'published', published_urls: { instagram: 'https://www.instagram.com/p/abc/' } })
})

test('a post prepared from an occasion of the calendar', async ({ page, loggedInOwner }) => {
  void loggedInOwner
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/social?mese=2027-02')
  await page.getByRole('link', { name: 'Prepara un post per San Valentino' }).click()
  await page.waitForURL(/\/social\/nuovo\?/)
  await expect(page.getByText('San Valentino').first()).toBeVisible()
  await page.getByLabel('Titolo (lo vedi solo tu)').fill('San Valentino in negozio')
  await page.getByRole('checkbox', { name: 'Facebook' }).check()
  await page.getByLabel('Testo', { exact: true }).fill('Un regalo per chi ami.')
  await page.getByRole('button', { name: 'Salva bozza' }).click()
  await page.waitForURL(/\/social\/[0-9a-f-]{36}$/)
  const [row] = await db()`select occasion_key, status from public.social_posts where id = ${page.url().split('/').pop()!}`
  expect(row).toEqual({ occasion_key: 'san-valentino', status: 'draft' })
})
