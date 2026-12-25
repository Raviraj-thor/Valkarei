import 'dotenv/config'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL)
if (!process.env.TEST_DATABASE_URL) url.pathname = '/valkarei_test'
if (
  url.pathname !== '/valkarei_test' ||
  new URL(process.env.DATABASE_URL).pathname === url.pathname
)
  throw Error('Use a dedicated valkarei_test database')
Object.assign(process.env, {
  DATABASE_URL: url.href,
  ADMIN_EMAIL: 'admin-' + randomBytes(8).toString('hex') + '@example.org',
  ADMIN_INITIAL_PASSWORD: randomBytes(18).toString('hex'),
  API_PORT: '3101',
  APP_ORIGIN: 'http://localhost:5273',
})
const run = (...args) =>
  execFileSync(process.execPath, args, { stdio: 'inherit' })
run('node_modules/prisma/build/index.js', 'migrate', 'deploy')
run('--import', 'tsx', 'server/seed.ts')
if (process.argv[2] === 'browser')
  run('node_modules/@playwright/test/cli.js', 'test')
else run('node_modules/vitest/vitest.mjs', 'run', 'server')
