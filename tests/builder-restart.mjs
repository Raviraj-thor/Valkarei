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
      "import {app} from './server/app.ts';const s=app.listen(3199,'127.0.0.1',()=>process.send('ready'));process.on('message',()=>{s.close();s.closeAllConnections();process.exit(0)})",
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
  const d = p.getByRole('dialog')
  const counts = async () =>
    Promise.all(
      [
        'lead',
        'account',
        'contact',
        'opportunity',
        'crmRecord',
        'builderPage',
        'builderRelease',
      ].map((m) => db[m].count()),
    )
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
  await request('leads', { lastName: 'Grace', company: 'Restart Works' })
  await p.goto('/app-builder')
  await btn('Create New Page').click()
  await d.getByLabel('Page name').fill('Team home')
  await d
    .getByRole('combobox', { name: 'Page type', exact: true })
    .selectOption('HOME')
  await btn('Add KPI Card').click()
  await d.getByLabel('Display label').fill('Lead volume')
  const before = await counts()
  await btn('Preview').click()
  await d.locator('.ab-metric').filter({ hasText: /^1$/ }).waitFor()
  assert.equal(await d.locator('.ab-metric').innerText(), '1')
  assert.deepEqual(await counts(), before)
  console.log(
    'Preview matched lead count with unchanged CRM and page counts',
    before,
  )
  p.once('dialog', (e) => e.accept())
  await d.getByRole('button', { name: 'Activate', exact: true }).click()
  await p.getByText('Page activated.').waitFor()
  const read = () =>
    db.builderPage.findUniqueOrThrow({
      where: { slot: 'HOME:All' },
      include: { releases: true },
    })
  const active = await read()
  await request(
    'builder/' + active.id,
    { page: { ...active.draft, name: 'Unpublished' }, version: active.version },
    'PUT',
  )
  const saved = await read()
  await stop()
  await boot()
  assert.deepEqual(await read(), saved)
  console.log(
    'Identical published snapshot and separate draft after restart',
    saved.id,
    saved.version,
    saved.liveVersion,
  )
  await p.goto('/home')
  await p.getByRole('heading', { name: 'Team home' }).waitFor()
  await p.locator('.ab-metric').filter({ hasText: /^1$/ }).waitFor()
  assert.equal(await p.locator('.ab-metric').innerText(), '1')
  await request('leads', { lastName: 'New', company: 'Another lead' })
  await p.reload()
  await p.getByText('Lead volume').waitFor()
  await p
    .locator('.ab-metric')
    .getByText('2', { exact: true })
    .or(p.locator('.ab-metric').filter({ hasText: /^2$/ }))
    .first()
    .waitFor()
  console.log('Home uses published version and live updated lead count')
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
