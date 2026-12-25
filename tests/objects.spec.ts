import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
test('Admin configures a custom object, dynamic controls and record lifecycle', async ({
  page,
}) => {
  test.setTimeout(90000)
  const label = 'Parcel ' + randomUUID().slice(0, 6),
    plural = label + 's'
  await page.goto('/')
  await page.getByText('Admin', { exact: true }).click()
  await page.locator('[name=email]').fill(process.env.ADMIN_EMAIL!)
  await page
    .locator('[name=password]')
    .fill(process.env.ADMIN_INITIAL_PASSWORD!)
  await page.getByText('Sign in', { exact: true }).click()
  const aside = page.locator('aside')
  await aside.getByTitle('Object Manager').click()
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  await button('New Custom Object').click()
  await dialog.getByLabel('Object label').fill(label)
  await dialog.getByLabel('Plural label').fill(plural)
  await expect(dialog.getByLabel('API name')).toHaveValue(
    label.toLowerCase().replace(' ', '_'),
  )
  await dialog.getByRole('button', { name: 'Next' }).click()
  await dialog.getByLabel('Record name label').fill('Tracking reference')
  await button('Save').click()
  await expect(aside.getByTitle(plural)).toHaveCount(1)
  for (const [name, kind] of [
    ['Carrier', 'Picklist'],
    ['Insured', 'Checkbox'],
    ['Tags', 'Multi-Select Picklist'],
    ['Contact email', 'Email'],
    ['Shipment date', 'Date'],
    ['Cost', 'Currency'],
  ]) {
    await button('New Field').click()
    await dialog.getByLabel('Field label').fill(name)
    await dialog.getByLabel('Data type').selectOption(kind)
    if (kind.endsWith('Picklist'))
      await dialog.getByLabel('Picklist values').fill('North\nSouth')
    if (name === 'Carrier') await dialog.getByLabel('Required').check()
    await button('Save').click()
    await expect(dialog).toHaveCount(0)
    await expect(
      page.getByRole('cell', { name, exact: true }).first(),
    ).toBeVisible()
  }
  await aside.getByTitle(plural).click()
  await button('New ' + label).click()
  await dialog.getByLabel('Tracking reference').fill('Blue parcel')
  await dialog.getByLabel('Carrier').selectOption('North')
  await dialog.getByLabel('Insured').check()
  await dialog.getByLabel('Tags').selectOption(['North', 'South'])
  await dialog.getByLabel('Contact email').fill('parcel@example.org')
  await dialog.getByLabel('Shipment date').fill('2026-12-01')
  await dialog.getByLabel('Cost').fill('42.75')
  await button('Save').click()
  await expect(page.getByText('Record saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('North, South')).toBeVisible()
  await expect(page.getByText('$42.75')).toBeVisible()
  await button('Edit').click()
  await dialog.getByLabel('Tracking reference').fill('Green parcel')
  await button('Save').click()
  await expect(
    page.getByRole('heading', { name: 'Green parcel' }),
  ).toBeVisible()
  const objectURL = page.url().split('?')[0]
  await page.goto(objectURL)
  await page.getByLabel('Search records').fill('Green')
  await button('Green parcel').click()
  await button('Delete').click()
  await button('Confirm delete').click()
  await expect(page.getByText('Record deleted.')).toBeVisible()
  await aside.getByTitle('Object Manager').click()
  await page.locator('main table').getByRole('link', { name: plural }).click()
  page.once('dialog', (d) => d.accept())
  await button('Disable object').click()
  await expect(aside.getByTitle(plural)).toHaveCount(0)
  await expect(button('Enable object')).toBeVisible()
})
