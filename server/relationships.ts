import { Router } from 'express'
import { z } from 'zod'
import { builtins, native } from '../src/relations'
import { singular } from '../src/crmFields'
import { db, requireAuth, requireRole, requirePermission } from './security'
import { id, table, RecordError } from './records'
import { locked, logChange, customErrors } from './objects'
import { key } from './definitions'
import { definitions, reference } from './links'
export const relationships = Router()
relationships.use(requireAuth, requirePermission('records.read'))
relationships.get('/:target/:record/incoming', async (req, res) => {
  const { target, record } = req.params
  if (!native(target)) id.parse(target)
  await reference(db, target, id.parse(record))
  const rows = await db.relationship.findMany({
    where: { target, enabled: true, source: { enabled: true } },
    select: {
      id: true,
      label: true,
      sourceId: true,
      source: { select: { plural: true, searchable: true } },
    },
  })
  res.json(
    rows.map((r) => ({
      id: r.id,
      label: r.label,
      sourceId: r.sourceId,
      plural: r.source.plural,
      searchable: r.source.searchable,
    })),
  )
})
relationships.use(
  requireRole('ADMIN'),
  requirePermission('configuration.manage'),
)
relationships.get('/:source', async (req, res) => {
  const source = req.params.source
  if (native(source)) {
    return res.json(
      await Promise.all(
        builtins
          .filter(([m]) => m === source)
          .map(async ([m, target, key, label]) => ({
            id: key,
            key,
            label,
            target,
            targetLabel: singular[target],
            kind: 'LOOKUP',
            required: false,
            enabled: true,
            policy: 'RESTRICT',
            multiple: true,
            builtin: true,
            count: await table(db, m).count({
              where: { [key]: { not: null } },
            }),
          })),
      ),
    )
  }
  await db.customObject.findUniqueOrThrow({ where: { id: id.parse(source) } })
  res.json(await definitions(db, source, true))
})
const settings = z.strictObject({
  label: z.string().trim().min(1).max(80),
  required: z.boolean(),
  enabled: z.boolean(),
  multiple: z.boolean(),
  policy: z.enum(['RESTRICT', 'SET_NULL']),
})
const create = settings.extend({
  key,
  kind: z.enum(['LOOKUP', 'MASTER_DETAIL']),
  target: z.string().min(1).max(50),
})
for (const method of ['post', 'patch'] as const) {
  const edit = method === 'patch'
  relationships[method](
    edit ? '/:source/:relationship' : '/:source',
    async (req, res) => {
      const sourceId = id.parse(req.params.source)
      const result = await db.$transaction(async (tx) => {
        await tx.$executeRaw`LOCK TABLE "Relationship" IN SHARE ROW EXCLUSIVE MODE`
        const obj = await locked(tx, sourceId)
        const old = edit
          ? await tx.relationship.findUniqueOrThrow({
              where: {
                sourceId,
                id: id.parse(
                  'relationship' in req.params ? req.params.relationship : null,
                ),
              },
            })
          : null
        const input = old
          ? {
              ...old,
              ...settings
                .partial()
                .refine((v) => Object.keys(v).length > 0)
                .parse(req.body),
            }
          : create.parse(req.body)
        const {
          target,
          key: apiName,
          kind,
          required,
          policy,
          enabled,
          multiple,
          label,
        } = input
        if (target === sourceId)
          throw new RecordError('Self relationships are not supported.')
        if (obj.fields.some((f) => f.key === apiName))
          throw new RecordError('A field already uses this API name.', 409)
        const targetId = native(target) ? null : id.parse(target)
        if (targetId)
          await tx.customObject.findUniqueOrThrow({
            where: { id: targetId, ...(enabled ? { enabled: true } : {}) },
          })
        if (kind === 'MASTER_DETAIL' && !required)
          throw new RecordError('A master-detail parent is required.')
        if (required && policy !== 'RESTRICT')
          throw new RecordError(
            'Required relationships must restrict deletion.',
          )
        if (required && (enabled || kind === 'MASTER_DETAIL')) {
          const count = old
            ? await tx.recordLink.count({ where: { relationshipId: old.id } })
            : 0

          const edges = await tx.relationship.findMany({
            where: { enabled: true, required: true },
            select: { sourceId: true, target: true },
          })
          const visited = new Set<string>()
          function reachesSource(k: string): boolean {
            if (k === sourceId) return true
            if (visited.has(k)) return false
            visited.add(k)
            return edges.some(
              (e) => e.sourceId === k && reachesSource(e.target),
            )
          }
          if (reachesSource(target))
            throw new RecordError('Required relationships cannot form a cycle.')
          if (count !== obj._count.records)
            throw new RecordError(
              'Link every record before requiring this relationship.',
              409,
            )
        }
        if (old && !multiple && old.multiple) {
          const rows = await tx.recordLink.findMany({
            where: { relationshipId: old.id },
          })
          if (
            new Set(
              rows.map(
                (r) =>
                  r.parentId ||
                  r.leadId ||
                  r.contactId ||
                  r.accountId ||
                  r.opportunityId,
              ),
            ).size !== rows.length
          )
            throw new RecordError(
              'Some targets already have multiple children.',
              409,
            )
        }
        const data = { required, policy, enabled, multiple, label }
        const row = old
          ? await tx.relationship.update({ where: { id: old.id }, data })
          : await tx.relationship.create({
              data: { ...data, kind, sourceId, targetId, target, key: apiName },
            })
        await tx.customObject.update({
          where: { id: sourceId },
          data: { updatedAt: new Date() },
        })
        await logChange(
          tx,
          res,
          obj,
          old ? 'CONFIGURATION_CHANGE' : 'CREATE',
          row.id,
          (!old
            ? 'Created'
            : old.enabled !== enabled
              ? enabled
                ? 'Enabled'
                : 'Disabled'
              : 'Updated') +
            ' relationship ' +
            apiName,
          old
            ? {
                required: old.required,
                policy: old.policy,
                enabled: old.enabled,
                multiple: old.multiple,
                label: old.label,
              }
            : undefined,
          { ...data, target, key: apiName, kind },
        )
        return row
      })
      res.status(edit ? 200 : 201).json(result)
    },
  )
}
relationships.use(customErrors)
