// Run only via tests/isolated.mjs build hosted.
import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { request } from 'node:http'
import { spawnSync } from 'node:child_process'
import { chromium } from 'playwright'
import { validateHost } from '../server/hostConfig.ts'
const env = process.env,
  u = new URL(env.DATABASE_URL)
assert(
  u.host === '127.0.0.1:57388' &&
    u.pathname === '/portfolio_qa' &&
    env.QA_DATA_DIR &&
    env.NODE_ENV === 'production',
)
const host = 'portfolio-qa.onrender.com',
  origin = 'https://' + host
Object.assign(env, {
  APP_ORIGIN: origin,
  NEON_HOST: 'ep-qa.ap-southeast-1.aws.neon.tech',
  ADMIN_EMAIL: 'owner@example.org',
  RECRUITER_EMAIL: 'viewer@example.org',
  ADMIN_INITIAL_PASSWORD: randomUUID(),
  RECRUITER_INITIAL_PASSWORD: randomUUID(),
  PORT: '10001',
})
env.CONFIRM_DEMO_BOOTSTRAP = env.NEON_HOST
const sample = new URL(u)
sample.host = env.NEON_HOST
sample.port = ''
sample.pathname = '/valkarei_demo'
sample.search = 'sslmode=require&sslaccept=strict'
const config = { ...env, DATABASE_URL: sample.href }
for (const init of [false, true]) {
  assert.equal(validateHost(config, init), 10001)
  for (const query of [
    'sslaccept=strict',
    'sslmode=require',
    'sslmode=require&sslaccept=accept_invalid_certs',
    'sslmode=require&sslaccept=strict&sslaccept=strict',
    'sslmode=require&sslaccept=strict&sslaccept=accept_invalid_certs',
    'sslmode=require&sslaccept=',
    'sslmode=require&sslaccept=invalid',
    'sslmode=require&sslmode=require&sslaccept=strict',
  ]) {
    const invalid = new URL(sample)
    invalid.search = query
    assert.throws(() =>
      validateHost({ ...config, DATABASE_URL: invalid.href }, init),
    )
  }
}
for (const change of [
  { DATABASE_URL: u.href },
  { DATABASE_URL: sample.origin },
  { NEON_HOST: 'other' },
  { DATABASE_URL: sample.href.replace('require', 'disable') },
  { DATABASE_URL: sample.href.replace('valkarei_demo', 'postgres') },
  { APP_ORIGIN: 'http://' + host },
  { RECRUITER_EMAIL: env.ADMIN_EMAIL },
  { RECRUITER_INITIAL_PASSWORD: env.ADMIN_INITIAL_PASSWORD },
  { CONFIRM_DEMO_BOOTSTRAP: '' },
  { NODE_ENV: 'development' },
])
  assert.throws(() => validateHost({ ...config, ...change }, true))
for (const cmd of ['start', 'hosted:init']) {
  const result = spawnSync(process.execPath, [env.QA_NPM, 'run', cmd], {
    timeout: 15000,
    encoding: 'utf8',
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Hosted startup failed/)
}
console.log('PASS configuration and both CLI refusals')
const { db } = await import('../server/security.ts')
const [row] =
  await db.$queryRaw`SELECT current_setting('data_directory') AS dir`
assert.equal(realpathSync(row.dir), realpathSync(env.QA_DATA_DIR))
const { bootstrap, checkMarker } = await import('../server/bootstrap.ts')
await db.$executeRaw`CREATE TABLE qa_sentinel (id int)`
await assert.rejects(bootstrap)
await db.$executeRaw`DROP TABLE qa_sentinel`
await bootstrap()
await bootstrap()
await checkMarker()
assert.equal(await db.user.count(), 2)
assert.equal(await db.lead.count(), 25)
assert.equal(await db.account.count(), 10)
assert.equal(await db.contact.count(), 20)
assert.equal(await db.opportunity.count(), 12)
assert.equal(await db.crmRecord.count(), 3)
console.log('PASS nonempty guard, migrations and repeat bootstrap')
const { app } = await import('../server/app.ts')
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const port = server.address().port
function call(path, method = 'GET', headers = {}, body) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          host,
          'x-forwarded-proto': 'https',
          'x-forwarded-for': '192.0.2.1',
          ...headers,
        },
      },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          }),
        )
      },
    )
    req.on('error', reject)
    req.end(body)
  })
}
let browser
try {
  const viewer = {
    role: 'Viewer',
    email: env.RECRUITER_EMAIL,
    password: env.RECRUITER_INITIAL_PASSWORD,
  }
  const login = '/api/auth/login'
  const post = (data, path = login, cookie = '', source = origin) =>
    call(
      path,
      'POST',
      {
        'content-type': 'application/json',
        'x-valkarei': '1',
        cookie,
        origin: source,
      },
      JSON.stringify(data),
    )
  assert.equal(
    (await call('/', 'GET', { 'x-forwarded-proto': 'http' })).status,
    403,
  )
  assert.equal((await call('/', 'GET', { host: 'example.org' })).status, 403)
  assert.equal((await call('/api/health')).status, 200)
  assert.match((await call('/home')).body.toString(), /data-hosted/)
  assert.equal((await call('/assets/missing.js')).status, 404)
  assert.equal(
    (await post(viewer, login, '', 'https://example.org')).status,
    403,
  )
  for (const role of ['Editor', 'Viewer'])
    assert.equal(
      (await post({ name: 'Test', role, email: 'new@example.org' })).status,
      400,
    )
  assert.equal((await post({ ...viewer, password: randomUUID() })).status, 401)
  assert.equal((await post({ ...viewer, role: 'Admin' })).status, 401)
  assert.equal(await db.user.count(), 2)
  const signed = await post(viewer)
  assert.equal(signed.status, 200)
  assert.deepEqual(JSON.parse(signed.body).permissions, ['records.read'])
  const full = signed.headers['set-cookie'][0]
  for (const flag of [
    '__Host-valkarei=',
    'HttpOnly',
    'Secure',
    'SameSite=Strict',
    'Path=/',
  ])
    assert(full.includes(flag))
  const cookie = full.split(';')[0]
  for (const path of ['/api/auth/me', '/api/leads'])
    assert.equal((await call(path, 'GET', { cookie })).status, 200)
  assert.equal((await call('/api/unknown', 'GET', { cookie })).status, 404)
  assert.equal((await post({}, '/api/leads', cookie)).status, 403)
  assert.equal((await post({}, '/api/auth/logout', cookie)).status, 204)
  assert.equal((await call('/api/auth/me', 'GET', { cookie })).status, 401)
  const admin = await post({
    email: env.ADMIN_EMAIL,
    password: env.ADMIN_INITIAL_PASSWORD,
    role: 'Admin',
  })
  assert.equal(admin.status, 200)
  assert.equal(JSON.parse(admin.body).role, 'ADMIN')
  await db.user.update({
    where: { email: viewer.email },
    data: { isActive: false },
  })
  assert.equal((await post(viewer)).status, 401)
  await db.user.update({
    where: { email: viewer.email },
    data: { isActive: true },
  })
  console.log('PASS proxy, SPA, API, origin, roles, cookie and logout')
  browser = await chromium.launch({ channel: 'msedge' })
  const p = await browser.newPage()
  const failed = []
  await p.route('**/*', async (route) => {
    const r = route.request(),
      url = new URL(r.url())
    if (url.origin !== origin) return route.abort()
    const headers = await r.allHeaders()
    const result = await call(
      url.pathname + url.search,
      r.method(),
      headers,
      r.postDataBuffer(),
    )
    if (result.status >= 500) failed.push(url.pathname)
    const out = {}
    for (const [k, v] of Object.entries(result.headers))
      if (!['transfer-encoding', 'connection', 'keep-alive'].includes(k))
        out[k] = Array.isArray(v) ? v[0] : v
    await route.fulfill({ ...result, headers: out })
  })
  await p.goto(origin + '/home')
  await p.getByText('Unauthorized', { exact: true }).waitFor()
  await p.getByRole('link', { name: 'Sign in' }).click()
  await p.locator('[name=email]').fill(viewer.email)
  assert.equal(await p.getByText('Editor', { exact: true }).count(), 0)
  assert.equal(await p.locator('[name=name]').count(), 0)
  await p.locator('[name=password]').fill(viewer.password)
  await p.getByRole('button', { name: 'Sign in' }).click()
  await p.getByText('Welcome, Portfolio').first().waitFor({ timeout: 10000 })
  await p.getByText('Leads by status').waitFor()
  await p.waitForLoadState('networkidle')
  await p.reload()
  await p.getByText('Welcome, Portfolio').first().waitFor({ timeout: 10000 })
  await p.getByText('Leads by status').waitFor()
  await p.waitForLoadState('networkidle')
  assert.deepEqual(failed, [])
  console.log(
    'PASS Edge built login and session reload through simulated HTTPS proxy',
  )
} finally {
  await browser?.close()
  await new Promise((resolve) => server.close(resolve))
  await db.$disconnect()
}
