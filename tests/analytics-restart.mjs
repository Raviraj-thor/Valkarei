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
  p.setDefaultTimeout(8500)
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
    assert.ok(r.ok(), path + ' ' + r.status())
    return r.json()
  }
  const { newPlan, newBoard } = await import('../src/analyticsModel.ts')
  await request('leads', { company: 'North', lastName: 'Restart' })
  const report = await request('analytics/reports', {
    definition: {
      ...newPlan(),
      name: 'North leads',
      audience: 'All',
      group: 'company',
      rules: [{ field: 'company', op: 'Equals', value: 'North', group: 1 }],
    },
  })
  const dash = await request('analytics/boards', {
    board: {
      ...newBoard(),
      name: 'Restart dashboard',
      active: true,
      default: true,
      audience: 'All',
      widgets: [
        {
          title: 'Count',
          width: 2,
          type: 'Record Count',
          reportId: report.id,
          filters: [],
        },
      ],
    },
  })
  const read = async () => [
    await db.report.findUniqueOrThrow({ where: { id: report.id } }),
    await db.dashboard.findUniqueOrThrow({
      where: { id: dash.id },
      include: { widgets: true },
    }),
  ]
  const before = await read()
  await stop()
  await boot()
  assert.deepEqual(await read(), before)
  assert.equal(
    (await request('analytics/reports/' + report.id + '/run', {})).count,
    1,
  )
  await p.goto('/dashboards')
  await p.getByRole('heading', { name: 'Restart dashboard' }).waitFor()
  assert.equal(await p.locator('.ra-number').innerText(), '1')
  await request('leads', { company: 'Other', lastName: 'Ignore' })
  await request('leads', { company: 'North', lastName: 'After restart' })
  await btn('Refresh').click()
  await p
    .locator('.ra-number')
    .getByText('2', { exact: true })
    .or(p.locator('.ra-number').filter({ hasText: /^2$/ }))
    .first()
    .waitFor()
  assert.equal(await p.locator('.ra-number').innerText(), '2')
  console.log(
    'PASS: identical report, dashboard, default assignment and widgets after PostgreSQL/API restart. Filtered live count changed from 1 to 2.',
  )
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
