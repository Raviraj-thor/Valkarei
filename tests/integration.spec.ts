import { test, expect } from '@playwright/test'
test('Admin searches linked demo records and reopens them through Home', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByText('Admin', { exact: true }).click()
  await page.locator('[name=email]').fill(process.env.ADMIN_EMAIL!)
  await page
    .locator('[name=password]')
    .fill(process.env.ADMIN_INITIAL_PASSWORD!)
  await page.getByText('Sign in', { exact: true }).click()
  await page.locator('aside').getByTitle('Setup', { exact: true }).click()
  await expect(page.getByLabel('Editors can create records')).toBeChecked()
  await page.getByRole('button', { name: 'Load demo data' }).click()
  await expect(page.getByText(/fictional records|already loaded/)).toBeVisible()
  await page.getByLabel('Search workspace').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Filter modules').fill('Warehouse rollout')
  const tracked = page.waitForResponse(
    (r) => r.url().endsWith('/workspace/views') && r.status() === 204,
  )
  await dialog.getByRole('link', { name: /Warehouse rollout/ }).click()
  await tracked
  await expect(
    page.getByRole('link', { name: 'Aster Quay', exact: true }),
  ).toBeVisible()
  await page.locator('aside').getByTitle('Home', { exact: true }).click()
  await expect(
    page
      .locator('section.card')
      .filter({ hasText: 'Recent Records' })
      .getByRole('link', { name: /Warehouse rollout/ }),
  ).toBeVisible()
  await page.getByLabel('Notifications').click()
  await expect(
    dialog.getByRole('heading', { name: 'Recent Activity' }),
  ).toBeVisible()
})
