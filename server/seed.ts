import 'dotenv/config'
import { db } from './security'
import { seed } from './provision'
export { seed }
seed()
  .then(() => console.log('Roles and administrator ready'))
  .catch(() => {
    console.error(
      'Seed failed. Check migrations, reserved address and initial password configuration.',
    )
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
