import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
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

test('Flow canvas, validation, activation and real task history', async ({
  page,
}) => {
  test.setTimeout(90000)
  const call = api(page),
    name = 'Review ' + randomUUID().slice(0, 7)
  await page.goto('/flow-builder')
  const box = page.locator('.flowbox')
  const button = (name: string) =>
    box.getByRole('button', { name, exact: true })
  await button('New flow').click()
  await box.getByLabel('Flow name').fill(name)
  await box.getByLabel('Trigger').selectOption('MANUAL')
  await button('Create Task').click()
  await expect(box.locator('.react-flow__edge')).toHaveCount(2)
  await button('Validate').click()
  await expect(
    box.getByRole('status').filter({ hasText: 'needs a value' }),
  ).toBeVisible()
  await box.getByLabel('Message').fill(name)
  const node = box.locator('.flowblock.Create')
  const rect = await node.boundingBox()
  if (!rect) throw Error('Missing node')
  await page.mouse.move(rect.x + 45, rect.y + 20)
  await page.mouse.down()
  await page.mouse.move(rect.x + 90, rect.y + 40, { steps: 12 })
  await page.mouse.up()
  await expect
    .poll(async () => Math.abs((await node.boundingBox())!.x - rect.x))
    .toBeGreaterThan(10)
  await button('Validate').click()
  await expect(box.getByText('Flow is valid.')).toBeVisible()
  await button('Save').click()
  const row = box.locator('article').filter({ hasText: name })
  await expect(row).toBeVisible()
  await page.reload()
  await row.getByText('Edit', { exact: true }).click()
  await node.click()
  await expect(box.getByLabel('Message')).toHaveValue(name)
  await button('Back').click()
  await row.getByText('Activate', { exact: true }).click()
  await row.getByText('Run', { exact: true }).click()
  await call('leads', { company: name, lastName: name })
  await box.getByPlaceholder('Search Choose record').fill(name)
  const select = box.getByLabel('Select Choose record')
  await expect(select.locator('option').filter({ hasText: name })).toHaveCount(
    1,
  )
  await select.selectOption({ index: 1 })
  await button('Next').click()
  await button('Submit').click()
  await expect(box.getByText('COMPLETED', { exact: true })).toBeVisible()
  await button('Done').click()
  await row.getByText('History', { exact: true }).click()
  await expect(box.getByText('3 steps')).toBeVisible()
  await button('Back').click()
  await row.getByText('Deactivate', { exact: true }).click()
  await expect(row.getByText('Inactive')).toBeVisible()
  await page.goto('/tasks')
  await expect(box.getByText(name, { exact: true })).toBeVisible()
  await page.goto('/app-builder')
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Create New Page' }).click()
  await dialog.getByLabel('Page name').fill('Inbox preview')
  await dialog
    .getByRole('button', { name: 'Add Flow Inbox', exact: true })
    .click()
  await dialog.getByRole('button', { name: 'Preview', exact: true }).click()
  await expect(
    dialog.locator('.flowbox').getByText(name, { exact: true }),
  ).toBeVisible()
  await expect(
    dialog.locator('.flowbox').getByRole('checkbox', { name, exact: true }),
  ).toBeDisabled()
})
test('Screen input validation, previous and submission', async ({ page }) => {
  const call = api(page),
    name = 'Screen ' + randomUUID().slice(0, 7)
  const { emptyGraph, step } = await import('../src/flowModel')
  const draft = emptyGraph(),
    screen = { ...step('Screen'), key: 'reason', title: 'Reason' },
    note = { ...step('Notification'), value: '$var.reason' }
  draft.type = 'SCREEN'
  draft.name = name
  draft.nodes.splice(1, 0, screen, note)
  draft.nodes.forEach((n, i) => (n.next = draft.nodes[i + 1]?.id ?? ''))
  const f = await call('flows', { draft })
  const path = 'flows/' + f.id
  await call(path + '/activate', { version: 1 })
  await call('leads', { company: name, lastName: name })
  await page.goto('/flow-builder')
  const box = page.locator('.flowbox'),
    btn = (name: string) => box.getByRole('button', { name, exact: true })
  await box
    .locator('article')
    .filter({ hasText: name })
    .getByText('Run', { exact: true })
    .click()
  await box.getByPlaceholder('Search Choose record').fill(name)
  const select = box.getByLabel('Select Choose record')
  await expect(select.locator('option').filter({ hasText: name })).toHaveCount(
    1,
  )
  await select.selectOption({ index: 1 })
  await btn('Next').click()
  await expect(box.getByLabel('Reason')).toBeVisible()
  await btn('Next').click()
  await expect(box.getByRole('alert')).toContainText('required')
  await box.getByLabel('Reason').fill(name)
  await btn('Next').click()
  await btn('Previous').click()
  await expect(box.getByLabel('Reason')).toHaveValue(name)
  await btn('Next').click()
  await btn('Submit').click()
  await expect(box.getByText('COMPLETED', { exact: true })).toBeVisible()
  await call(path + '/deactivate', { version: 2 })
})
