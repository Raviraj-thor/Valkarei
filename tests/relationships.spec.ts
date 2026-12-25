import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
test('Admin wizard, linked records, related add, filtering and protection', async ({
  page,
}) => {
  test.setTimeout(90000)
  const tag = randomUUID().slice(0, 7)
  const name = 'Station ' + tag,
    plural = 'Sensors ' + tag
  await page.goto('/')
  await page.getByText('Admin', { exact: true }).click()
  await page.locator('[name=email]').fill(process.env.ADMIN_EMAIL!)
  await page
    .locator('[name=password]')
    .fill(process.env.ADMIN_INITIAL_PASSWORD!)
  await page.getByText('Sign in', { exact: true }).click()
  await expect(page.getByText('Leads by status')).toBeVisible()
  const post = async (path: string, data: object) => {
    const res = await page.request.post('/api/' + path, {
      headers: { origin: process.env.APP_ORIGIN!, 'X-Valkarei': '1' },
      data,
    })
    expect(res.status()).toBe(201)
    return res.json()
  }
  const parent = await post('accounts', { name })
  const source = await post('objects', {
    key: 'sensor_' + tag,
    label: 'Sensor',
    plural,
  })
  await page.goto('/object-manager?object=' + source.id)
  const dialog = page.getByRole('dialog')
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const next = () => dialog.getByRole('button', { name: 'Next' }).click()
  await button('New relationship').click()
  await dialog.getByRole('combobox').selectOption('MASTER_DETAIL')
  await next()
  await dialog.getByRole('combobox').selectOption('accounts')
  await next()
  await dialog.getByLabel('Relationship label').fill('Station')
  await next()
  await expect(dialog.getByLabel('Required parent')).toBeChecked()
  await next()
  await next()
  await next()
  await button('Save relationship').click()
  await expect(page.getByRole('cell', { name: 'Master-Detail' })).toBeVisible()
  await page.locator('aside').getByTitle(plural, { exact: true }).click()
  await button('New Sensor').click()
  await dialog.locator('[name=value_name]').fill('Pressure ' + tag)
  await dialog.getByPlaceholder('Search Station').fill(name)
  await dialog.getByLabel('Select Station').selectOption(parent.id)
  await button('Save').click()
  await expect(page.getByText('Record saved.')).toBeVisible()
  await page.reload()
  await page.getByRole('link', { name, exact: true }).click()
  const section = page.locator('.related').filter({ hasText: plural })
  await expect(section.getByRole('heading')).toHaveText(plural + ' (1)')
  await section.getByText('+ Add related').click()
  await expect(dialog.getByLabel('Select Station')).toHaveValue(parent.id)
  await dialog.locator('[name=value_name]').fill('Humidity ' + tag)
  await button('Save').click()
  await page.getByRole('link', { name, exact: true }).click()
  await expect(section.getByRole('heading')).toHaveText(plural + ' (2)')
  await section.getByRole('textbox').fill('Humidity')
  await expect(section.getByRole('heading')).toHaveText(plural + ' (1)')
  await section.getByRole('link', { name: 'Edit', exact: true }).click()
  await expect(dialog.locator('[name=value_name]')).toHaveValue(
    'Humidity ' + tag,
  )
  await dialog.getByText('Cancel').click()
  await page.getByRole('link', { name, exact: true }).click()
  await section
    .getByRole('link', { name: 'Delete', exact: true })
    .first()
    .click()
  await expect(dialog.getByText('Confirm delete')).toBeVisible()
  await dialog.getByText('Cancel').click()
  await page.getByRole('link', { name, exact: true }).click()
  await button('Delete').click()
  await button('Confirm delete').click()
  await expect(dialog.getByRole('alert')).toContainText(
    'protected relationship',
  )
  await button('Cancel').click()
  await page.locator('aside').getByTitle(plural, { exact: true }).click()
  await page
    .getByLabel('Filter by relationship')
    .selectOption({ label: 'Station' })
  await page.getByPlaceholder('Search Station').fill(name)
  await page.getByLabel('Select Station').selectOption(parent.id)
  await expect(page.getByText(/2 records · Page/)).toBeVisible()
  await page.setViewportSize({ width: 375, height: 812 })
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375)
})
