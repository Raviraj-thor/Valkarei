import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { placement, type FieldInfo } from '../src/layoutTypes'
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByText('Admin', { exact: true }).click()
  await page.locator('[name=email]').fill(process.env.ADMIN_EMAIL!)
  await page
    .locator('[name=password]')
    .fill(process.env.ADMIN_INITIAL_PASSWORD!)
  await page.getByText('Sign in', { exact: true }).click()
  await expect(page.getByText('Leads by status')).toBeVisible()
})
function api(page: Page) {
  return async (
    path: string,
    data?: object,
    method = data ? 'POST' : 'GET',
  ) => {
    const result = await page.request.fetch('/api/' + path, {
      method,
      headers: { origin: process.env.APP_ORIGIN!, 'X-Valkarei': '1' },
      data,
    })
    expect(result.ok(), path + ' ' + result.status()).toBeTruthy()
    return result.status() === 204 ? null : result.json()
  }
}
test('Design, drag, preview and reload a custom layout, then use it on forms and details', async ({
  page,
}) => {
  test.setTimeout(90000)
  const call = api(page),
    tag = randomUUID().slice(0, 7)
  const obj = await call('objects', {
    key: 'unit' + tag,
    label: 'Device',
    plural: 'Devices ' + tag,
  })
  for (const key of ['serial', 'notes', 'memo'])
    await call('objects/' + obj.id + '/fields', {
      key,
      label: key,
      kind: 'Text',
      defaultValue: key === 'serial' ? undefined : 'Retained',
    })
  const account = await call('accounts', { name: 'Station ' + tag })
  await call('relationships/' + obj.id, {
    kind: 'LOOKUP',
    required: false,
    enabled: true,
    policy: 'SET_NULL',
    multiple: true,
    label: 'Station',
    key: 'station',
    target: 'accounts',
  })
  await page.goto('/page-layouts')
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  await page.getByLabel('Object for new layout').selectOption(obj.id)
  await btn('New layout').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Available fields')).toBeVisible()
  await dialog.getByLabel('Layout name').fill(tag)
  await dialog.getByLabel('Default layout').check()
  await btn('Add section').click()
  await btn('Remove section').click()
  await btn('Add serial').click()
  await btn('Remove field').click()
  await btn('Add serial').click()
  await dialog.getByLabel('Display label').fill('Asset code')
  await dialog.getByLabel('Required', { exact: true }).check()
  await page.locator('.pl-props').getByLabel('Move up').click()
  await expect(page.locator('.pl-block .pl-item').first()).toContainText(
    'Asset code',
  )
  await btn('Add section').click()
  await dialog.getByLabel('Section title').fill('Support')
  await dialog.getByLabel('Columns').selectOption('1')
  await btn('Add notes').click()
  await dialog.getByLabel('Read-only').check()
  await btn('Add memo').click()
  await dialog.getByLabel('Visible', { exact: true }).uncheck()
  await page.locator('.pl-block').last().getByLabel('Move up').click()
  await expect(page.locator('.pl-block').first()).toContainText('Support')
  const from = await page.getByLabel('Drag memo', { exact: true }).boundingBox()
  const to = await page
    .locator('.pl-block')
    .first()
    .locator('.pl-item')
    .first()
    .boundingBox()
  await page.mouse.move(from!.x + 8, from!.y + 8)
  await page.mouse.down()
  await page.mouse.move(to!.x + 60, to!.y + 15, { steps: 14 })
  await page.mouse.up()
  await expect(page.locator('.pl-block .pl-item').first()).toContainText('memo')
  await btn('Add Station').click()
  await dialog.getByLabel('Display label').fill('Location')
  await btn('Preview').click()
  await expect(dialog.getByText('Asset code *')).toBeVisible()
  await expect(dialog.getByText('memo')).toHaveCount(0)
  expect(
    (await call('layouts')).some((l: { name: string }) => l.name === tag),
  ).toBe(false)
  await btn('Back to editor').click()
  await btn('Save layout').click()
  await expect(page.getByText('Layout created.')).toBeVisible()
  await page.reload()
  await page.getByRole('row').filter({ hasText: tag }).getByText('Edit').click()
  await expect(dialog.getByLabel('Layout name')).toHaveValue(tag)
  await expect(page.locator('.pl-block').first()).toContainText('Support')
  await btn('Cancel').click()
  await page.goto('/custom/' + obj.id)
  await btn('New Device').click()
  await expect(dialog.locator('[name=value_memo]')).toHaveCount(0)
  await expect(dialog.locator('[name=value_notes]')).toBeDisabled()
  await expect(dialog.getByLabel('Asset code')).toHaveAttribute('required', '')
  await dialog.locator('[name=value_name]').fill('Sensor ' + tag)
  await dialog.getByPlaceholder('Search Location').fill(account.name)
  await dialog.getByLabel('Select Location').selectOption(account.id)
  await dialog.getByLabel('Asset code').fill('AC-1')
  await btn('Save').click()
  await expect(page.getByText('Record saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('AC-1')).toBeVisible()
  await expect(page.locator('.layout-group h3').first()).toHaveText('Support')
  await btn('Edit').click()
  await dialog.getByLabel('Asset code').fill('AC-2')
  await btn('Save').click()
  await expect(page.getByText('AC-2')).toBeVisible()
  const saved = await call(
    'custom/' +
      obj.id +
      '/records/' +
      new URL(page.url()).searchParams.get('id'),
  )
  expect(saved.links.station.id).toBe(account.id)
  expect(saved.values).toMatchObject({
    notes: 'Retained',
    memo: 'Retained',
    serial: 'AC-2',
  })
})
test('Standard Account layout changes create, detail and edit, then restores built-in', async ({
  page,
}) => {
  const call = api(page),
    tag = randomUUID().slice(0, 7)
  const info: FieldInfo[] = await call('layouts/fields/accounts')
  const fields = info.map((f, i) => ({
    ...placement(f, (i % 2) + 1),
    label: f.key === 'name' ? 'Organization' : f.label,
  }))
  const body = {
    name: 'Business ' + tag,
    active: true,
    isDefault: true,
    sections: [{ title: 'Business profile', columns: 2, fields }],
  }
  const layout = await call('layouts', { ...body, objectKey: 'accounts' })
  try {
    await page.goto('/accounts')
    await page.getByRole('button', { name: 'New Account' }).click()
    const form = page.getByRole('dialog')
    await form.getByLabel('Organization *').fill('Studio ' + tag)
    await form.getByText('Save', { exact: true }).click()
    await expect(page.getByText('Account saved.')).toBeVisible()
    await page.reload()
    await expect(
      page.locator('dt').filter({ hasText: 'Organization' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await form.getByLabel('Organization *').fill('Branch ' + tag)
    await form.getByText('Save', { exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Branch ' + tag }),
    ).toBeVisible()
  } finally {
    await call(
      'layouts/' + layout.id,
      { ...body, version: 1, isDefault: false, active: false },
      'PUT',
    )
    await call('layouts/' + layout.id + '?version=2', undefined, 'DELETE')
  }
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Branch ' + tag }),
  ).toBeVisible()
  await expect(page.getByText('Business profile')).toHaveCount(0)
})

test('Manage copies, activation, default assignment and protected deletion', async ({
  page,
}) => {
  const tag = randomUUID().slice(0, 8)
  const call = api(page)
  const obj = await call('objects', {
    key: 'kit' + tag,
    label: 'Kit',
    plural: 'Kits ' + tag,
  })
  await page.goto('/page-layouts')
  await page.getByLabel('Object for new layout').selectOption(obj.id)
  await page.getByText('New layout', { exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Layout name').fill('Alpha ' + tag)
  await dialog.getByText('Save layout').click()
  const row = (name: string) =>
    page.getByRole('row').filter({ hasText: name + ' ' + tag })
  await row('Alpha').getByText('Clone').click()
  await dialog.getByLabel('Layout name').fill('Beta ' + tag)
  await dialog.getByText('Create copy').click()
  await row('Beta').getByText('Activate', { exact: true }).click()
  await row('Beta').getByText('Set default', { exact: true }).click()
  await expect(row('Beta').getByText('Deactivate')).toBeDisabled()
  await row('Beta').getByText('Edit').click()
  await dialog.getByLabel('Layout name').fill('Final ' + tag)
  await dialog.getByText('Save layout').click()
  await row('Final').getByText('Use built-in').click()
  await row('Final').getByText('Deactivate').click()
  page.once('dialog', (d) => d.accept())
  await row('Final').getByText('Delete').click()
  await expect(page.getByText('Layout deleted.')).toBeVisible()
  await page.reload()
  await expect(row('Alpha')).toBeVisible()
  await expect(row('Final')).toHaveCount(0)
})
