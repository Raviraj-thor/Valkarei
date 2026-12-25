import { randomUUID } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import {
  mkdtempSync,
  writeFileSync,
  unlinkSync,
  realpathSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, dirname, basename } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { PrismaClient } from '@prisma/client'
import { createServer } from 'vite'
import { chromium } from 'playwright'
if (process.platform !== 'win32')
  throw Error('Requires the Windows embedded PostgreSQL dependencies')
const base = realpathSync(tmpdir()),
  dir = mkdtempSync(resolve(base, 'valkarei-verify-')),
  data = resolve(dir, 'cluster')
const pw = randomUUID(),
  file = resolve(dir, 'init.txt'),
  port = 56439
const origin = 'http://localhost:5279'
Object.assign(process.env, {
  ADMIN_EMAIL: 'verify@example.org',
  ADMIN_INITIAL_PASSWORD: randomUUID(),
  API_PORT: '3199',
  APP_ORIGIN: origin,
  DATABASE_URL:
    'postgresql://postgres:' + pw + '@127.0.0.1:' + port + '/postgres',
})
const run = (name, ...args) =>
  execFileSync(
    resolve(
      'node_modules/@embedded-postgres/windows-x64/native/bin/' + name + '.exe',
    ),
    args,
    { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] },
  )
const ctl = (cmd) =>
  run(
    'pg_ctl',
    '-D',
    data,
    '-w',
    '-l',
    resolve(dir, 'postgres.log'),
    '-o',
    '-h 127.0.0.1 -p ' + port,
    cmd,
  )
const node = (...args) =>
  execFileSync(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'] })
let running = false,
  api,
  db,
  vite,
  b
async function boot() {
  ctl('start')
  running = true
  db = new PrismaClient()
  console.log(
    'PostgreSQL started',
    await db.$queryRawUnsafe('select pg_postmaster_start_time() as started'),
  )
  api = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      "import {app} from './server/app.ts';import {startWorker} from './server/flowEngine.ts';if(process.env.RUN_WORKER)startWorker();const s=app.listen(3199,'127.0.0.1',()=>process.send('ready'));process.on('message',()=>{s.close();s.closeAllConnections();process.exit(0)})",
    ],
    { windowsHide: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] },
  )
  await Promise.race([
    once(api, 'message'),
    once(api, 'exit').then(() => {
      throw Error('API startup failure')
    }),
  ])
  console.log('API PID', api.pid)
}
async function stop() {
  if (api && api.exitCode === null) {
    const ended = once(api, 'exit')
    api.send('stop')
    await ended
  }
  if (db) await db.$disconnect()
  if (running) {
    ctl('stop')
    running = false
  }
}
try {
  writeFileSync(file, pw, { flag: 'wx' })
  run(
    'initdb',
    '-D',
    data,
    '-U',
    'postgres',
    '-A',
    'scram-sha-256',
    '--pwfile=' + file,
    '-E',
    'UTF8',
    '--locale=C',
  )
  unlinkSync(file)
  await boot()
  node('node_modules/prisma/build/index.js', 'migrate', 'deploy')
  node('--import', 'tsx', 'server/seed.ts')
  vite = await createServer({ server: { port: 5279 } })
  await vite.listen()
  b = await chromium.launch({ channel: 'msedge' })
  const p = await b.newPage({ baseURL: origin })
  p.setDefaultTimeout(20000)
  const btn = (name) => p.getByRole('button', { name, exact: true })
  await p.goto('/')
  await btn('Admin').click()
  await p.locator('[name=email]').fill(process.env.ADMIN_EMAIL)
  await p.locator('[name=password]').fill(process.env.ADMIN_INITIAL_PASSWORD)
  await btn('Sign in').click()
  await p.getByText('Leads by status').waitFor()

  const request = async (path, body, method = 'POST') => {
    const r = await p.request.fetch('/api/' + path, {
      method,
      data: body,
      headers: { origin, 'X-Valkarei': '1' },
    })
    assert.ok(
      r.ok(),
      path + ' ' + r.status() + (r.ok() ? '' : ' ' + (await r.json()).error),
    )
    return r.json()
  }
  const { newPlan, newBoard } = await import('../src/analyticsModel.ts')
  const { placement } = await import('../src/layoutTypes.ts')
  const { emptyGraph, step } = await import('../src/flowModel.ts')
  const get = (path) => request(path, undefined, 'GET')
  const errors = []
  p.on('pageerror', (e) => errors.push(e.name))
  const counts = () =>
    Promise.all(
      [
        'lead',
        'account',
        'contact',
        'opportunity',
        'crmRecord',
        'customObject',
        'customField',
        'relationship',
        'recordLink',
      ].map((m) => db[m].count()),
    )
  for (let pass = 0; pass < 2; pass++) {
    node('--import', 'tsx', 'server/seed-demo.ts')
    assert.deepEqual(await counts(), [25, 10, 20, 12, 3, 1, 2, 1, 3])
  }
  console.log('PASS two demo seeds, same 70 records and three links')
  assert.equal((await get('health')).status, 'ok')
  const snap = async (name) => {
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({
      path: 'docs/screenshots/' + name + '.png',
      animations: 'disabled',
    })
  }
  await p.setViewportSize({ width: 1440, height: 960 })
  await p.reload()
  await p.getByText('Leads by status').waitFor()
  await p.getByText('25', { exact: true }).first().waitFor()
  assert.equal(
    await p.getByText('Signed in successfully', { exact: true }).count(),
    0,
  )
  await snap('home')
  const launcher = p.getByRole('button', { name: 'App launcher', exact: true })
  await launcher.focus()
  await p.keyboard.press('Enter')
  const dialog = p.getByRole('dialog')
  await dialog.waitFor()
  await p.keyboard.press('Tab')
  assert.ok(await dialog.evaluate((el) => el.contains(document.activeElement)))
  await p.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  console.log('PASS launcher Enter, Tab and Escape')
  const lead = await request('leads', {
    lastName: 'Harbor',
    company: 'Northwind Studio',
  })
  await request('leads/' + lead.id, { status: 'Qualified' }, 'PUT')
  const convert = 'leads/' + lead.id + '/convert',
    body = {
      opportunity: { name: 'Studio rollout', amount: 24500, probability: 60 },
    }
  const converted = await request(convert, body)
  const prior = await counts()
  assert.equal(
    (
      await p.request.post('/api/' + convert, {
        data: body,
        headers: { origin, 'X-Valkarei': '1' },
      })
    ).status(),
    409,
  )
  assert.deepEqual(await counts(), prior)
  const accountId = converted.convertedAccountId
  assert.equal(
    (await get('contacts/' + converted.convertedContactId)).accountId,
    accountId,
  )
  assert.equal(
    (await get('opportunities/' + converted.convertedOpportunityId))
      .primaryContactId,
    converted.convertedContactId,
  )
  const obj = await request('objects', {
    key: 'delivery',
    label: 'Delivery',
    plural: 'Deliveries',
    reports: true,
  })
  for (const [key, label, kind] of [
    ['units', 'Units', 'Number'],
    ['note', 'Note', 'Text'],
  ])
    await request('objects/' + obj.id + '/fields', { key, label, kind })
  const lookup = await request('relationships/' + obj.id, {
    kind: 'LOOKUP',
    required: false,
    enabled: true,
    policy: 'RESTRICT',
    multiple: true,
    label: 'Client',
    key: 'client',
    target: 'accounts',
  })
  const fields = await get('layouts/fields/' + obj.id)
  await request('layouts', {
    name: 'Fulfilment',
    objectKey: obj.id,
    active: true,
    isDefault: true,
    sections: [
      {
        title: 'Dispatch',
        columns: 2,
        fields: fields.map((f) => ({
          ...placement(f),
          required: f.required || f.key === 'units',
          readOnly: f.key === 'note',
        })),
      },
    ],
  })
  const collection = 'custom/' + obj.id + '/records'
  const row = await request(collection, {
    values: { name: 'South dock', units: 4 },
    links: { client: accountId },
  })
  await request(collection + '/' + row.id, { values: { units: 6 } }, 'PUT')
  const layout = await get('layouts/effective/' + obj.id)
  assert.ok(
    layout.sections[0].fields.some((f) => f.key === 'note' && f.readOnly),
  )
  assert.ok(
    layout.sections[0].fields.some((f) => f.key === 'units' && f.required),
  )
  const draft = emptyGraph()
  draft.name = 'Confirm dispatch'
  draft.target = obj.id
  draft.event = 'UPDATE'
  const decision = step('Decision'),
    update = step('Update Record'),
    task = step('Create Task')
  decision.rules = [
    { left: '$record.units', op: 'Greater Than', right: '6', group: 1 },
  ]
  decision.otherwise = draft.nodes[1].id
  update.values = [{ field: 'units', value: '10' }]
  task.value = 'Confirm shipment'
  draft.nodes.splice(1, 0, decision, update, task)
  draft.nodes.forEach((n, i) => (n.next = draft.nodes[i + 1]?.id ?? ''))
  await request('flows/validate', draft)
  const flow = await request('flows', { draft })
  await request('flows/' + flow.id + '/activate', { version: flow.version })
  await request(collection + '/' + row.id, { values: { units: 8 } }, 'PUT')
  await p.goto('/home')
  await p.getByText('Leads by status').waitFor()
  await stop()
  process.env.RUN_WORKER = '1'
  await boot()
  for (let i = 0; i < 40 && !(await db.flowItem.count()); i++)
    await new Promise((r) => setTimeout(r, 300))
  assert.equal(await db.flowItem.count(), 1)
  assert.deepEqual(await get('layouts/effective/' + obj.id), layout)
  const saved = await get(collection + '/' + row.id)
  assert.equal(saved.values.units, 10)
  assert.equal(saved.links.client.id, accountId)
  const jobs = await get('flows/' + flow.id + '/history')
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].state, 'COMPLETED')
  console.log(
    'PASS conversion deduplication, custom lookup, required/read-only layout and one automated update after restart',
  )
  const custom = await request('analytics/reports', {
    definition: {
      ...newPlan(),
      name: 'Units by client',
      target: obj.id,
      columns: ['name', lookup.id + '.name', 'units'],
      format: 'Summary',
      group: lookup.id + '.name',
      metric: 'Sum',
      measure: 'units',
      chart: 'Bar',
    },
  })
  assert.deepEqual(
    (await request('analytics/reports/' + custom.id + '/run', {})).rows,
    [['Northwind Studio', 10]],
  )
  const sales = await request('analytics/reports', {
    definition: {
      ...newPlan(),
      name: 'Pipeline by stage',
      target: 'opportunities',
      columns: ['name', 'stage', 'amount'],
      format: 'Summary',
      group: 'stage',
      metric: 'Sum',
      measure: 'amount',
      chart: 'Bar',
    },
  })
  const leads = await request('analytics/reports', {
    definition: {
      ...newPlan(),
      name: 'Leads by source',
      group: 'leadSource',
      chart: 'Donut',
    },
  })
  const widget = (reportId, title, type, width = 1) => ({
    reportId,
    title,
    type,
    width,
    filters: [],
  })
  const dash = await request('analytics/boards', {
    board: {
      ...newBoard(),
      name: 'Sales overview',
      kind: 'Sales',
      active: true,
      default: true,
      widgets: [
        widget(sales.id, 'Open pipeline', 'Pipeline Summary'),
        widget(leads.id, 'Total leads', 'Record Count'),
        widget(custom.id, 'Units dispatched', 'KPI'),
        widget(sales.id, 'Opportunity value by stage', 'Bar', 2),
        widget(leads.id, 'Acquisition channels', 'Donut'),
      ],
    },
  })
  const result = await request('analytics/dashboard', { id: dash.id })
  assert.equal(result[2].total, 10)
  assert.equal(result[1].count, 26)
  assert.equal(
    result[0].total,
    Number(
      (
        await db.opportunity.aggregate({
          where: { stage: { notIn: ['Closed Won', 'Closed Lost'] } },
          _sum: { amount: true },
        })
      )._sum.amount,
    ),
  )
  await p.goto('/dashboards')
  await p.locator('.ra-plot').last().waitFor()
  assert.equal(await p.locator('.ra-plot svg').count(), 2)
  for (const plot of await p.locator('.ra-plot svg').all())
    assert.ok((await plot.boundingBox()).height > 100)
  await snap('dashboard')
  await p.goto('/reports')
  await p
    .locator('.ra article')
    .filter({ hasText: 'Pipeline by stage' })
    .getByText('Run', { exact: true })
    .click()
  await p.locator('.ra tbody tr').first().waitFor()
  await snap('report')
  await p.setViewportSize({ width: 375, height: 812 })
  for (const route of [
    'home',
    'leads',
    'dashboards',
    'reports',
    'flow-builder',
    'page-layouts',
    'app-builder',
    'object-manager',
  ]) {
    await p.goto('/' + route, { waitUntil: 'networkidle' })
    const width = await p.evaluate(() => document.documentElement.scrollWidth)
    console.log(route, 'viewport', width)
    assert.ok(width <= 375, route + ' overflows')
    if (route === 'leads') {
      const filters = p.locator('.controls select')
      assert.ok((await filters.count()) >= 4)
      for (const filter of await filters.all())
        assert.ok((await filter.boundingBox()).width >= 140)
      await snap('mobile')
    }
  }
  await p.setViewportSize({ width: 1440, height: 960 })
  const ownerId = lead.ownerId
  for (let batch = 0; batch < 10; batch++)
    await db.lead.createMany({
      data: Array.from({ length: 250 }, (_, i) => ({
        ownerId,
        lastName: 'Demo ' + (batch * 250 + i),
        company: 'Sample Works',
      })),
    })
  const big = await request('analytics/reports', {
    definition: {
      ...newPlan(),
      name: 'Portfolio export',
      rules: [
        { field: 'company', op: 'Equals', value: 'Sample Works', group: 1 },
      ],
    },
  })
  const metrics = {}
  async function timing(label, fn) {
    const times = []
    for (let i = 0; i < 5; i++) {
      const t = performance.now()
      await fn()
      times.push(Math.round(performance.now() - t))
    }
    metrics[label] = times.sort((a, b) => a - b)
  }
  await timing('100 leads', async () =>
    assert.equal((await get('leads?pageSize=100')).items.length, 100),
  )
  await timing('Home', () => get('dashboard'))
  await timing('Five widgets', () =>
    request('analytics/dashboard', { id: dash.id }),
  )
  await timing('Report', async () =>
    assert.equal(
      (await request('analytics/reports/' + big.id + '/run', {})).count,
      2500,
    ),
  )
  await timing('CSV', async () => {
    const response = await p.request.post(
      '/api/analytics/reports/' + big.id + '/csv',
      { data: {}, headers: { origin, 'X-Valkarei': '1' } },
    )
    assert.equal(response.status(), 200)
    assert.equal((await response.text()).split('\r\n').length, 2501)
  })
  const t = performance.now()
  await p.goto('/leads?pageSize=100')
  await p.locator('main tbody tr').nth(99).waitFor()
  console.log(
    '100 rows rendered ms',
    Math.round(performance.now() - t),
    metrics,
  )
  assert.deepEqual(errors, [])
  const { integrity } = await import('./integrity.mjs')
  await integrity(db)
  console.log('PASS release rehearsal')
} finally {
  await b?.close()
  await vite?.close()
  await stop()
  if (
    realpathSync(dir) === dir &&
    dirname(dir) === base &&
    basename(dir).startsWith('valkarei-verify-')
  )
    rmSync(dir, { recursive: true, maxRetries: 3 })
}
