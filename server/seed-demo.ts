import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { seedDemo } from './demo'
import { db, email } from './security'
try {
  const owner = await db.user.findUniqueOrThrow({
    where: { email: email.parse(process.env.ADMIN_EMAIL) },
  })
  console.log('Added demo records', await seedDemo(owner.id, randomUUID()))
} finally {
  await db.$disconnect()
}
