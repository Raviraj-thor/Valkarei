import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  mkdtempSync,
  realpathSync,
  writeFileSync,
  unlinkSync,
  rmSync,
  symlinkSync,
  copyFileSync,
  mkdirSync,
  existsSync,
} from 'node:fs'
import { resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { PrismaClient } from '@prisma/client'
import assert from 'node:assert/strict'
const root = process.cwd(),
  base = realpathSync(tmpdir()),
  dir = mkdtempSync(resolve(base, 'valkarei-qa-')),
  data = resolve(dir, 'pg')
const env = { ...process.env }
for (const key of Object.keys(env))
  if (
    /^(PG|PRISMA_|FLOW_|ADMIN_|DOTENV_|RENDER|NEON_|RECRUITER_|TEST_DATABASE|DATABASE_URL|NODE_ENV|RUN_WORKER)/.test(
      key,
    )
  )
    delete env[key]
const run = (cmd, args, stdio = 'inherit') =>
  execFileSync(cmd, args, { cwd: dir, env, stdio, windowsHide: true })
const bin = resolve(
  root,
  'node_modules/@embedded-postgres/windows-x64/native/bin',
)
const port =
    process.argv.length === 2 || process.argv.includes('hosted')
      ? 57388
      : 57387,
  pw = randomUUID(),
  file = resolve(dir, 'init.txt')
const ctl = (cmd) =>
  run(resolve(bin, 'pg_ctl.exe'), [
    '-D',
    data,
    '-w',
    '-l',
    resolve(dir, 'postgres.log'),
    '-o',
    '-h 127.0.0.1 -p ' + port,
    cmd,
  ])
const node = (...args) => run(process.execPath, args)
const npmCLI =
  process.env.npm_execpath || resolve(root, '.tools/package/bin/npm-cli.js')
const npm = (script) => node(npmCLI, 'run', script)
let started = false
try {
  const files = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean)
  for (const f of files) {
    if (
      !/^(src|server|tests|prisma|public)\/|^[\w.-]+\.(json|ts|js|mjs|html)$/.test(
        f,
      ) ||
      /\.env|\.local$/.test(f)
    )
      continue
    const target = resolve(dir, f)
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(resolve(root, f), target)
  }
  assert(!existsSync(resolve(dir, '.env')))
  symlinkSync(
    resolve(root, 'node_modules'),
    resolve(dir, 'node_modules'),
    'junction',
  )
  writeFileSync(file, pw, { flag: 'wx', mode: 0o600 })
  run(
    resolve(bin, 'initdb.exe'),
    [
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
    ],
    ['ignore', 'ignore', 'inherit'],
  )
  unlinkSync(file)
  ctl('start')
  started = true
  const url = new URL('postgresql://postgres@127.0.0.1:' + port + '/postgres')
  url.password = pw
  env.DATABASE_URL = url.href
  process.chdir(dir)
  const db = new PrismaClient({ datasourceUrl: url.href })
  try {
    const [row] =
      await db.$queryRaw`SELECT current_setting('data_directory') AS dir, inet_server_port() AS port`
    assert.equal(realpathSync(row.dir), realpathSync(data))
    assert.equal(row.port, port)
    await db.$executeRawUnsafe('CREATE DATABASE valkarei_test')
    await db.$executeRawUnsafe('CREATE DATABASE portfolio_qa')
  } finally {
    await db.$disconnect()
  }
  const tasks = process.argv.slice(2)
  const check = (key, fn) => {
    if (tasks.length && !tasks.includes(key)) return
    console.log('START', key)
    try {
      fn()
      console.log('PASS', key)
    } catch {
      console.log('FAIL', key)
      process.exitCode = 1
    }
  }
  check('validate', () =>
    node('node_modules/prisma/build/index.js', 'validate'),
  )
  check('types', () => node('node_modules/typescript/bin/tsc', '--noEmit'))
  for (const script of ['lint', 'build', 'test', 'e2e'])
    check(script, () => npm(script))
  for (const script of [
    'builder-restart',
    'flow-restart',
    'analytics-restart',
    'release',
  ])
    check(script, () => node('tests/' + script + '.mjs'))
  check('hosted', () => {
    url.pathname = '/portfolio_qa'
    Object.assign(env, {
      DATABASE_URL: url.href,
      QA_NPM: npmCLI,
      QA_DATA_DIR: data,
      NODE_ENV: 'production',
    })
    node('--import', 'tsx', 'tests/hosted.mjs')
  })
} finally {
  process.chdir(root)
  if (started) ctl('stop')
  if (existsSync(resolve(dir, 'node_modules')))
    unlinkSync(resolve(dir, 'node_modules'))
  if (
    realpathSync(dir) === dir &&
    dirname(dir) === base &&
    dir.startsWith(resolve(base, 'valkarei-qa-'))
  )
    rmSync(dir, { recursive: true, maxRetries: 3 })
}
