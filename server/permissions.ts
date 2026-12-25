import { Router } from 'express'
import { z } from 'zod'
import {
  db,
  audit,
  grants,
  requireAuth,
  requirePermission,
  requireRole,
} from './security'
export const permissions = Router()
permissions.use(
  requireAuth,
  requireRole('ADMIN'),
  requirePermission('permissions.manage'),
)
const include = { permissions: { select: { key: true } } }
permissions.get('/', async (_, res) => {
  const roles = await db.role.findMany({ include, orderBy: { name: 'asc' } })
  res.json(
    roles.map((r) => ({
      role: r.name,
      keys: r.permissions
        .map((p) => p.key)
        .filter((k) => grants[r.name].includes(k)),
    })),
  )
})
permissions.patch('/EDITOR', async (req, res) => {
  const input = z
    .strictObject({ create: z.boolean(), update: z.boolean() })
    .parse(req.body)
  const keys = [
    'records.read',
    ...(input.create ? ['records.create'] : []),
    ...(input.update ? ['records.update'] : []),
  ]
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Role" WHERE name='EDITOR' FOR UPDATE`
    const where = { name: 'EDITOR' as const }
    const before = await tx.role.findUniqueOrThrow({ where, include })
    await tx.role.update({
      where,
      data: { permissions: { set: keys.map((key) => ({ key })) } },
    })
    await audit(tx, res.locals.requestId, res.locals.actor, {
      module: 'Permissions',
      action: 'PERMISSION_CHANGE',
      recordId: before.id,
      recordName: 'Editor',
      changeSummary: 'Updated Editor record permissions',
      beforeValues: { keys: before.permissions.map((p) => p.key) },
      afterValues: { keys },
    })
    return { role: 'EDITOR', keys }
  })
  res.json(result)
})
