import { randomUUID } from 'node:crypto'
import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { db, email, password, grants, audit, selection } from './security'
export async function seed() {
  const address = email.parse(process.env.ADMIN_EMAIL)
  const hash = await bcrypt.hash(
    password.parse(process.env.ADMIN_INITIAL_PASSWORD),
    12,
  )
  await db.$transaction(async (tx) => {
    for (const name of ['ADMIN', 'EDITOR', 'VIEWER'] as const) {
      await tx.role.upsert({
        where: { name },
        update: {},
        create: {
          name,
          permissions: {
            connectOrCreate: grants[name].map((key) => ({
              where: { key },
              create: { key },
            })),
          },
        },
      })
    }
    const role = await tx.role.findUniqueOrThrow({ where: { name: 'ADMIN' } })
    const created = await tx.user.createMany({
      skipDuplicates: true,
      data: [
        {
          email: address,
          name: 'Administrator',
          authenticationType: 'PASSWORD',
          passwordHash: hash,
          roleId: role.id,
        },
      ],
    })
    const admin = await tx.user.findUniqueOrThrow({
      where: { email: address },
      select: selection,
    })
    if (created.count)
      await audit(tx, randomUUID(), null, {
        module: 'Users',
        action: 'CREATE',
        recordId: admin.id,
        recordName: admin.name,
        changeSummary: 'Provisioned administrator through seed',
        afterValues: { role: 'ADMIN' },
      })
    if (admin.role.name !== 'ADMIN' || admin.authenticationType !== 'PASSWORD')
      throw Error('Reserved email unavailable')
  })
}
seed()
  .then(() => console.log('Roles and administrator ready'))
  .catch(() => {
    console.error(
      'Seed failed. Check migrations, reserved address and initial password configuration.',
    )
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
