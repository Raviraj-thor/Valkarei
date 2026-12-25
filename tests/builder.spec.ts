import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { placement, type FieldInfo } from '../src/layoutTypes'
import { makeBlock, type Blueprint } from '../src/builderModel'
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

test('Build, drag, nest, undo, preview real data, save, publish and open from navigation', async ({
  page,
}) => {
  test.setTimeout(90000)
  const call = api(page),
    name = 'Workbench ' + randomUUID().slice(0, 7)
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  await page.locator('aside').getByTitle('Lightning App Builder').click()
  await button('Create New Page').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Page name').fill(name)
  await button('Add Two Columns').click()
  const from = dialog.getByLabel('Drag KPI Card', { exact: true })
  const target = dialog.getByText(
    'Drag a component here or click one in the palette',
    { exact: true },
  )
  await from.scrollIntoViewIfNeeded()
  const a = await from.boundingBox(),
    b = await target.boundingBox()
  await page.mouse.move(a!.x + 8, a!.y + 8)
  await page.mouse.down()
  await page.mouse.move(b!.x + 30, b!.y + 12, { steps: 15 })
  await page.mouse.up()
  await expect(
    dialog.getByRole('combobox', { name: 'Container', exact: true }),
  ).not.toHaveValue('')
  await dialog.getByLabel('Display label').fill('Customer count')
  await dialog.getByLabel('Data source').selectOption('accounts')
  await button('Duplicate').click()
  await button('Delete component').click()
  await button('Undo').click()
  await expect(dialog.locator('.ab-node')).toHaveCount(3)
  await button('Redo').click()
  await expect(dialog.locator('.ab-node')).toHaveCount(2)
  await button('Tree').click()
  await dialog.locator('.ab-outline').getByText('Customer count').click()
  await expect(dialog.getByLabel('Display label')).toHaveValue('Customer count')
  await button('Components').click()
  await button('Add Bar Chart').click()
  await button('Preview').click()
  const total = (await call('accounts')).total
  await expect(dialog.locator('.ab-metric')).toHaveText(total.toLocaleString())
  await expect(dialog.locator('.ab-bar').first()).toBeVisible()
  await button('Mobile preview').click()
  await expect(dialog.locator('.ab-preview')).toHaveAttribute(
    'data-device',
    'Mobile',
  )
  expect(
    await dialog.locator('.ab-preview').evaluate((e) => e.clientWidth),
  ).toBeLessThanOrEqual(375)
  await button('Tablet preview').click()
  await expect(dialog.locator('.ab-preview')).toHaveAttribute(
    'data-device',
    'Tablet',
  )
  await button('Desktop preview').click()
  expect(
    (await call('builder')).some((r: { name: string }) => r.name === name),
  ).toBe(false)
  await button('Back to editor').click()
  await button('Save Draft').click()
  await expect(page.getByText('Draft saved.')).toBeVisible()
  await page.reload()
  const row = page.getByRole('row').filter({ hasText: name })
  await row.getByText('Edit Page').click()
  await expect(dialog.getByText('Customer count')).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await dialog.getByRole('button', { name: 'Activate', exact: true }).click()
  await expect(page.getByText('Page activated.')).toBeVisible()
  const app = page.locator('aside').getByTitle(name)
  await app.click()
  await expect(page.locator('.ab-metric')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Customer count')).toBeVisible()
  await page.goto('/app-builder')
  page.once('dialog', (d) => d.accept())
  await row.getByText('Deactivate').click()
  await expect(page.getByText('Page deactivated.')).toBeVisible()
  await expect(app).toHaveCount(0)
})
test('Assigned record pages use current record data on all standard objects and custom Part 6 fields', async ({
  page,
}) => {
  test.setTimeout(90000)
  const call = api(page),
    tag = randomUUID().slice(0, 7)
  const obj = await call('objects', {
    key: 'valve' + tag,
    label: 'Valve',
    plural: 'Valves ' + tag,
  })
  await call('objects/' + obj.id + '/fields', {
    key: 'serial',
    label: 'Serial',
    kind: 'Text',
  })
  const fields: FieldInfo[] = await call('layouts/fields/' + obj.id)
  await call('layouts', {
    objectKey: obj.id,
    name: 'Units',
    active: true,
    isDefault: true,
    sections: [
      {
        title: 'Equipment',
        columns: 2,
        fields: fields.map((f) => ({
          ...placement(f),
          label: f.key === 'serial' ? 'Serial reference' : '',
        })),
      },
    ],
  })
  const records: Record<string, object> = {
    leads: { company: tag, lastName: tag },
    accounts: { name: tag, phone: tag },
    contacts: { lastName: tag, department: tag },
    opportunities: { name: tag, nextStep: tag },
    [obj.id]: { values: { name: tag, serial: 'Serial ' + tag } },
  }
  for (const [target, values] of Object.entries(records)) {
    const custom = target === obj.id
    const row = await call(
      custom ? 'custom/' + target + '/records' : target,
      values,
    )
    const name = 'Details ' + target
    const pageConfig: Blueprint = {
      name,
      target,
      kind: 'RECORD',
      audience: 'All',
      blocks: [makeBlock('Record Details', '', '')],
    }
    const saved = await call('builder', { page: pageConfig, activate: true })
    try {
      await page.goto((custom ? '/custom/' : '/') + target + '?id=' + row.id)
      await expect(page.locator('.ab-output dl')).toContainText(tag)
      if (custom) {
        await expect(page.locator('.ab-output')).toContainText(
          'Serial reference',
        )
        await expect(page.locator('.ab-output')).toContainText('Serial ' + tag)
        await page.getByRole('button', { name: 'Edit', exact: true }).click()
        await page.getByLabel('Serial reference').fill('Updated ' + tag)
        await page.getByRole('button', { name: 'Save', exact: true }).click()
        await expect(page.locator('.ab-output')).toContainText('Updated ' + tag)
      }
    } finally {
      await call('builder/' + saved.id + '/deactivate', {
        version: saved.version,
      })
    }
  }
})
test('Active list filters, sorts and paginates real custom object records', async ({
  page,
}) => {
  const call = api(page),
    tag = randomUUID().slice(0, 7)
  const obj = await call('objects', {
    key: 'zone' + tag,
    label: 'Zone',
    plural: 'Zones ' + tag,
  })
  await call('objects/' + obj.id + '/fields', {
    key: 'region',
    label: 'Region',
    kind: 'Picklist',
    options: ['East', 'West'],
  })
  for (const [name, region] of [
    ['Birch', 'East'],
    ['Acacia', 'East'],
    ['Cedar', 'West'],
  ])
    await call('custom/' + obj.id + '/records', { values: { name, region } })
  const table = {
    ...makeBlock('Data Table', '', obj.id),
    columns: ['region'],
    filter: 'region',
    value: 'East',
    limit: 1,
    sort: 'name',
    order: 'asc',
  }
  const saved = await call('builder', {
    page: {
      name: 'Zone list',
      kind: 'LIST',
      audience: 'All',
      target: obj.id,
      blocks: [table],
    },
    activate: true,
  })
  try {
    await page.goto('/custom/' + obj.id)
    const panel = page.locator('.ab-output')
    await expect(panel.getByText('Acacia')).toBeVisible()
    await expect(panel).toContainText('2 records')
    await panel.getByText('Next').click()
    await expect(panel.getByText('Birch')).toBeVisible()
    await panel.getByLabel('Filter Region').selectOption('West')
    await expect(panel.getByText('Cedar')).toBeVisible()
  } finally {
    await call('builder/' + saved.id + '/deactivate', {
      version: saved.version,
    })
  }
})

test('Published dashboard renders nested tabs, real filtered totals, safe text and charts', async ({
  page,
}) => {
  const call = api(page),
    tag = randomUUID().slice(0, 8)
  const tab = makeBlock('Tabs', '', '')
  const amount = makeBlock('KPI Card', tab.id, 'opportunities')
  amount.aggregate = 'amount'
  amount.query = tag
  amount.filter = 'stage'
  amount.value = 'Qualification'
  for (const stage of ['Qualification', 'Prospecting'])
    await call('opportunities', {
      name: 'Desk ' + tag,
      stage,
      amount: 3456.5,
      probability: 70,
    })
  const note = makeBlock('Text', tab.id, '')
  note.text = '<strong>Plain text</strong>'
  const config: Blueprint = {
    kind: 'APP',
    name: 'Analysis ' + tag,
    target: '',
    audience: 'All',
    blocks: [
      tab,
      amount,
      note,
      makeBlock('Pie Chart', '', ''),
      makeBlock('Line Chart', '', ''),
      makeBlock('Donut Chart', '', ''),
      makeBlock('Opportunity Forecast', '', ''),
    ],
  }
  const saved = await call('builder', { page: config, activate: true })
  try {
    await page.goto('/apps/' + saved.id)
    const panel = page.locator('.ab-output')
    await expect(panel.getByText('$3,456.50', { exact: true })).toBeVisible()
    await expect(panel.locator('.ab-pie')).toHaveCount(2)
    await expect(panel.locator('.ab-line')).toBeVisible()
    await panel.getByRole('button', { name: 'Text', exact: true }).click()
    await expect(panel.getByText(note.text)).toBeVisible()
    await page.setViewportSize({ width: 375, height: 812 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375)
  } finally {
    await call('builder/' + saved.id + '/deactivate', {
      version: saved.version,
    })
  }
})
