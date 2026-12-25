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

test('Report columns, filters, groups, chart preview, reload, export and clone', async ({
  page,
}) => {
  test.setTimeout(90000)
  const name = 'Review ' + randomUUID().slice(0, 8),
    apiCall = api(page)
  await apiCall('leads', { lastName: name, company: name })
  await page.locator('aside').getByTitle('Reports', { exact: true }).click()
  const panel = page.locator('.ra'),
    btn = (name: string) => panel.getByRole('button', { name, exact: true })
  await btn('New report').click()
  await panel.getByLabel('Report name').fill(name)
  await panel
    .locator('.ra-fields button')
    .filter({ hasText: 'Phone' })
    .first()
    .click()
  await btn('Move left phone').click()
  await btn('+ Add filter').click()
  await panel.getByLabel('Filter field').selectOption('company')
  await panel.getByLabel('Filter value').fill(name)
  await panel.getByLabel('Rows / X axis').selectOption('status')
  await panel.getByLabel('Report type').selectOption('Summary')
  await panel.getByLabel('Chart type').selectOption('Bar')
  await btn('Preview').click()
  await expect(
    panel.getByRole('img', { name: 'Bar chart of Count' }),
  ).toBeVisible()
  await expect(panel.locator('tbody tr')).toHaveCount(1)
  await btn('Save').click()
  const row = panel
    .locator('article')
    .filter({ has: page.locator('.ra-grow strong').filter({ hasText: name }) })
  await expect(row).toBeVisible()
  await page.reload()
  await row.getByText('Run', { exact: true }).click()
  await expect(panel.locator('tbody')).toContainText('New')
  const download = page.waitForEvent('download')
  await btn('Export CSV').click()
  expect((await download).suggestedFilename()).toBe('report.csv')
  await btn('Back').click()
  await row.getByText('Clone', { exact: true }).click()
  await expect(panel.getByLabel('Report name')).toHaveValue(name + ' copy')
  await expect(panel.getByLabel('Filter value')).toHaveValue(name)
})
test('Dashboard preview, widget resize, reordering, persistence and live refresh', async ({
  page,
}) => {
  test.setTimeout(90000)
  const name = 'Insights ' + randomUUID().slice(0, 8),
    call = api(page)
  const { newPlan } = await import('../src/analyticsModel')
  const r = await call('analytics/reports', {
    definition: {
      ...newPlan(),
      name,
      group: 'status',
      rules: [{ field: 'company', op: 'Equals', value: name, group: 1 }],
    },
  })
  await page.goto('/dashboards')
  const panel = page.locator('.ra'),
    btn = (name: string) => panel.getByRole('button', { name, exact: true })
  await btn('New dashboard').click()
  await panel.getByLabel('Dashboard name').fill(name)
  await panel.getByLabel('Active', { exact: true }).check()
  await btn('+ Add widget').click()
  await panel.getByLabel('Source report').first().selectOption(r.id)
  await panel.getByLabel('Widget title').first().fill('Matching leads')
  await panel.getByLabel('Width').first().selectOption('2')
  await btn('+ Add widget').click()
  await panel.getByLabel('Source report').last().selectOption(r.id)
  await panel.getByLabel('Widget type').last().selectOption('Donut')
  await panel.getByLabel('Widget title').last().fill('Status mix')
  await btn('Earlier').last().click()
  await expect(panel.getByLabel('Widget title').first()).toHaveValue(
    'Status mix',
  )
  await btn('Preview').click()
  await expect(panel.locator('.ra-number')).toHaveText('0')
  await btn('Save').click()
  const row = panel
    .locator('article')
    .filter({ has: page.locator('.ra-grow strong').filter({ hasText: name }) })
  await expect(row).toBeVisible()
  await page.reload()
  await row.getByText('Open', { exact: true }).click()
  await expect(panel.locator('.ra-grid article').last()).toHaveCSS(
    'grid-column-start',
    'span 2',
  )
  await call('leads', { lastName: name, company: name })
  await btn('Refresh').click()
  await expect(panel.locator('.ra-number')).toHaveText('1')
  await expect(
    panel.getByRole('img', { name: 'Donut chart of Count' }),
  ).toBeVisible()
})
