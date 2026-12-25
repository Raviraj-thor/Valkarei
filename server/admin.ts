import { Router } from 'express'
import { z } from 'zod'
import {
  db,
  selection,
  audit,
  profile,
  requireAuth,
  requireRole,
  requirePermission,
} from './security'
export const admin = Router()
admin.use(requireAuth, requireRole('ADMIN'))
admin.get('/audit-logs', requirePermission('audit.read'), async (_, res) => {
  res.json(
    await db.auditLog.findMany({
      orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
      take: 200,
    }),
  )
})
admin.use('/users', requirePermission('users.manage'))
admin.get('/users', async (_, res) => {
  res.json(
    (
      await db.user.findMany({
        select: selection,
        orderBy: { createdAt: 'asc' },
      })
    ).map(profile),
  )
})
admin.get('/users/:id', async (req, res) => {
  const id = z.cuid().parse(req.params.id)
  res.json(
    profile(
      await db.user.findUniqueOrThrow({ where: { id }, select: selection }),
    ),
  )
})
for (const field of ['role', 'status'] as const) {
  admin.patch('/users/:id/' + field, async (req, res) => {
    const id = z.cuid().parse(req.params.id)
    const role = field === 'role'
    const update = role
      ? {
          role: {
            connect: {
              name: z
                .strictObject({ role: z.enum(['EDITOR', 'VIEWER']) })
                .parse(req.body).role,
            },
          },
        }
      : z.strictObject({ isActive: z.boolean() }).parse(req.body)
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${id} FOR UPDATE`
      const before = await tx.user.findUniqueOrThrow({
        where: { id },
        select: selection,
      })
      if (
        before.id === res.locals.actor.id ||
        before.authenticationType !== 'DEMO' ||
        before.role.name === 'ADMIN'
      )
        return null
      const after = await tx.user.update({
        where: { id },
        data: update,
        select: selection,
      })
      await tx.session.deleteMany({ where: { userId: id } })
      await audit(tx, res.locals.requestId, res.locals.actor, {
        action: role ? 'ROLE_CHANGE' : 'UPDATE',
        module: 'Users',
        recordId: id,
        recordName: before.name,
        beforeValues: { role: before.role.name, isActive: before.isActive },
        afterValues: { role: after.role.name, isActive: after.isActive },
        changeSummary: role
          ? 'Role set to ' + after.role.name
          : after.isActive
            ? 'Account enabled'
            : 'Account disabled',
      })
      return profile(after)
    })
    if (!result)
      return res.status(403).json({ error: 'Protected administrator account.' })
    res.json(result)
  })
}
