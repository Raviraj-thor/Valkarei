import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { db, audit, selection } from './security'
import { seed } from './provision'
import { seedDemo } from './demo'
export async function checkMarker() {
  const rows = await db.$queryRaw<
    { endpoint: string }[]
  >`SELECT endpoint FROM portfolio_guard.target`
  if (rows.length !== 1 || rows[0].endpoint !== process.env.NEON_HOST)
    throw Error('Unknown database')
}
export async function bootstrap() {
  const [row] = await db.$queryRaw<
    { empty: boolean; marked: boolean }[]
  >`SELECT NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace) AS empty, to_regclass('portfolio_guard.target') IS NOT NULL AS marked`
  if (row.empty && !row.marked) {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`CREATE SCHEMA portfolio_guard`
      await tx.$executeRaw`CREATE TABLE portfolio_guard.target(endpoint text PRIMARY KEY)`
      await tx.$executeRaw`INSERT INTO portfolio_guard.target VALUES (${process.env.NEON_HOST})`
    })
  }
  await checkMarker()
  execFileSync(
    process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    { stdio: 'ignore' },
  )
  await seed()
  const owner = await db.user.findUniqueOrThrow({
    where: { email: process.env.ADMIN_EMAIL },
    select: selection,
  })
  const hash = await bcrypt.hash(process.env.RECRUITER_INITIAL_PASSWORD!, 12)
  await db.$transaction(async (tx) => {
    const email = process.env.RECRUITER_EMAIL!
    const existing = await tx.user.findUnique({
      where: { email },
      include: { role: true },
    })
    if (existing) {
      if (
        existing.role.name !== 'VIEWER' ||
        existing.authenticationType !== 'PASSWORD' ||
        !existing.passwordHash
      )
        throw Error('Invalid demo account')
      return
    }
    const user = await tx.user.create({
      data: {
        email,
        name: 'Portfolio Viewer',
        role: { connect: { name: 'VIEWER' } },
        authenticationType: 'PASSWORD',
        passwordHash: hash,
      },
    })
    await audit(tx, randomUUID(), owner, {
      action: 'CREATE',
      module: 'Users',
      recordId: user.id,
      changeSummary: 'Provisioned portfolio viewer',
    })
  })
  await seedDemo(owner.id, randomUUID())
}
