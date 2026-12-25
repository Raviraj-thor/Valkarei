import 'dotenv/config'
import { test, expect } from '@playwright/test'
import { modules } from '../src/modules'
test('desktop workspace', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Welcome back')).toBeVisible()
  await page.getByPlaceholder('Your full name').fill('Taylor')
  await page.locator('[name=email]').fill('t@example.org')
  await page.getByText('Sign in', { exact: true }).click()
  await expect(page.getByText('Welcome, Taylor')).toBeVisible()
  for (const item of modules.slice(1).filter((m) => !m.adminOnly)) {
    await page.locator('aside').getByTitle(item.name).click()
    await expect(
      page.getByRole('heading', { name: item.name, exact: true }),
    ).toBeVisible()
  }
  await page.goto('/home')
  await page.reload()
  await expect(page.getByText('Welcome, Taylor')).toBeVisible()
  await expect(page.locator('aside').getByTitle('User Management')).toHaveCount(
    0,
  )
  await page.goto('/users')
  await expect(page.getByText('Access denied')).toBeVisible()
  await page.getByText('Return home').click()
  await page.getByLabel('Toggle sidebar').click()
  await page.locator('aside').getByTitle('Home').click()
  await expect(page.getByText('Recent Records')).toBeVisible()
  await page.getByLabel('Profile').click()
  await page.getByText('Sign out').click()
  await expect(page.getByText('Welcome back')).toBeVisible()
})
test('mobile administrator', async ({ page }) => {
  test.skip(!process.env.ADMIN_INITIAL_PASSWORD || !process.env.ADMIN_EMAIL)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.getByText('Admin', { exact: true }).click()
  await page.locator('[name=email]').fill(process.env.ADMIN_EMAIL!)
  await page
    .locator('[name=password]')
    .fill(process.env.ADMIN_INITIAL_PASSWORD!)
  await page.getByText('Sign in', { exact: true }).click()
  await expect(page.getByText('Welcome, Administrator')).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375)
  await page.reload()
  await expect(page.getByText('Welcome, Administrator')).toBeVisible()
  await page.goto('/users')
  await expect(
    page.getByRole('heading', { name: 'User Management' }),
  ).toBeVisible()
  await expect(
    page.getByText(process.env.ADMIN_EMAIL!, { exact: true }),
  ).toBeVisible()
  await page.goto('/audit-logs')
  await expect(
    page.getByText('Signed in', { exact: true }).first(),
  ).toBeVisible()
  await page.getByLabel('App launcher').click()
  await page.getByRole('dialog').getByTitle('Leads').click()
  await expect(
    page.getByRole('heading', { name: 'Leads', exact: true }),
  ).toBeVisible()
})
