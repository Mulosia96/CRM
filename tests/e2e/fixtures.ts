import { test as base, expect, type Page } from '@playwright/test'
import { createAccount, createUser, TEST_PASSWORD } from './seed'

export async function login(page: Page, email: string) {
  await page.goto('/accedi')
  await page.getByLabel('Email').first().fill(email)
  await page.getByLabel('Password').fill(TEST_PASSWORD)
  await page.getByRole('button', { name: 'Entra', exact: true }).click()
  await page.waitForURL('**/inizio')
}

type Fixtures = { loggedInOwner: { userId: string; email: string; accountId: string } }

export const test = base.extend<Fixtures>({
  loggedInOwner: async ({ page }, provide) => {
    const user = await createUser()
    const { accountId } = await createAccount(user.userId, 'Pizzeria di prova')
    await login(page, user.email)
    await provide({ ...user, accountId })
  },
})

export { expect }
