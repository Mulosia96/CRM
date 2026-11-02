import { expect, login, test } from './fixtures'
import { addContact, addMembership, addOrder, createAccount, createUser, enrollContact, type Preset } from './seed'

async function memberOf(preset: Preset) {
  const owner = await createUser()
  const { accountId } = await createAccount(owner.userId, 'Bottega dei ruoli')
  const user = await createUser()
  await addMembership(accountId, user.userId, preset)
  const anna = await addContact(accountId, { firstName: 'Anna' })
  await enrollContact(accountId, anna)
  await addOrder(accountId, { contactId: anna, totalCents: 1200 })
  return { user, anna }
}

async function menuLinks(page: import('@playwright/test').Page, mobile: boolean): Promise<string[]> {
  if (mobile) {
    const bar = page.getByRole('navigation', { name: 'Menu in basso' })
    await bar.getByRole('button', { name: 'Altro' }).click()
    const names = [...(await bar.getByRole('link').allInnerTexts()), ...(await page.getByRole('menuitem').allInnerTexts())]
    await page.keyboard.press('Escape')
    return names.map(n => n.trim())
  }
  return (await page.getByRole('navigation', { name: 'Menu principale' }).getByRole('link').allInnerTexts()).map(n => n.trim())
}

test('cassa: no segments in the menu, no access to segments, loyalty and orders on the person page', async ({ page }, info) => {
  const { user, anna } = await memberOf('cassa')
  await login(page, user.email)
  const links = await menuLinks(page, info.project.name === 'mobile')
  expect(links).not.toContain('Segmenti')
  expect(links).toContain('Ordini')
  await page.goto('/segmenti')
  await expect(page.getByRole('heading', { name: 'Non hai accesso' })).toBeVisible()
  await page.goto(`/contatti/${anna}`)
  if (info.project.name === 'mobile') await page.getByRole('tab', { name: 'Collegamenti' }).click()
  await expect(page.getByRole('heading', { name: 'Fedeltà' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Ordini/ })).toBeVisible()
})

test('marketing: no loyalty and orders on the person page, no cash desk', async ({ page }, info) => {
  const { user, anna } = await memberOf('marketing')
  await login(page, user.email)
  const links = await menuLinks(page, info.project.name === 'mobile')
  expect(links).not.toContain('Ordini')
  expect(links).not.toContain('Fedeltà')
  await page.goto(`/contatti/${anna}`)
  await expect(page.getByRole('heading', { name: 'Anna' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Fedeltà' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /^Ordini/ })).toHaveCount(0)
  await page.goto('/fedelta/cassa')
  await expect(page.getByRole('heading', { name: 'Non hai accesso' })).toBeVisible()
})
