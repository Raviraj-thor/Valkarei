import 'dotenv/config'
import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync, unlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { PrismaClient } from '@prisma/client'
const url = new URL(process.env.DATABASE_URL)
if (
  url.host !== '127.0.0.1:55432' ||
  url.pathname !== '/valkarei' ||
  url.username !== 'postgres' ||
  !url.password ||
  url.password === 'CHANGE_ME'
)
  throw Error('Set the local PostgreSQL URL first')
const dir = resolve('.pgdata')
const run = (name, args, input) =>
  execFileSync(
    resolve(
      'node_modules/@embedded-postgres/windows-x64/native/bin/' + name + '.exe',
    ),
    args,
    { windowsHide: true, stdio: ['pipe', 'inherit', 'inherit'], input },
  )
if (process.argv[2] === 'stop') run('pg_ctl', ['-D', dir, '-w', 'stop'])
else {
  if (!existsSync(dir + '/PG_VERSION')) {
    const pw = resolve('.env.init.local')
    writeFileSync(pw, decodeURIComponent(url.password), {
      flag: 'wx',
      mode: 0o600,
    })
    try {
      run('initdb', [
        '-D',
        dir,
        '-U',
        'postgres',
        '-A',
        'scram-sha-256',
        '--pwfile=' + pw,
        '-E',
        'UTF8',
        '--locale=C',
      ])
    } finally {
      unlinkSync(pw)
    }
  }
  try {
    run('pg_ctl', ['-D', dir, 'status'])
  } catch {
    run('pg_ctl', [
      '-D',
      dir,
      '-l',
      resolve('postgres.log'),
      '-o',
      '-h 127.0.0.1 -p 55432',
      '-w',
      'start',
    ])
  }
  url.pathname = '/postgres'
  const db = new PrismaClient({ datasourceUrl: url.href })
  try {
    for (const name of ['valkarei', 'valkarei_test']) {
      const rows =
        await db.$queryRaw`SELECT datname FROM pg_database WHERE datname=${name}`
      if (!rows.length) await db.$executeRawUnsafe('CREATE DATABASE ' + name)
    }
    console.log('Local databases ready')
  } finally {
    await db.$disconnect()
  }
}
