import { enqueueRecord } from './flowQueue'
import type { Tx, Context } from './records'
import { checkRequired } from './layouts'
import {
  syncLinks,
  definitions,
  references,
  beforeDelete,
  relatedName,
  relationshipFilter,
} from './links'
import { Router } from 'express'
import { Prisma, type CrmRecord } from '@prisma/client'
import { z } from 'zod'
import { db, requireAuth, requirePermission } from './security'
import { RecordError, id, owner } from './records'
import {
  include,
  locked,
  logChange,
  customErrors,
  type Metadata,
} from './objects'
import { normalize, recordInput } from './definitions'
import type { Values } from '../src/customTypes'
export const custom = Router()
custom.use(requireAuth, requirePermission('records.read'))
const visible = (obj: Metadata) =>
  obj.fields.filter((f) => f.visible && f.enabled)
function project(obj: Metadata, row: CrmRecord) {
  const values = row.values as Values
  return {
    ...row,
    values: Object.fromEntries(
      visible(obj).map((f) => [f.key, values[f.key] ?? null]),
    ),
  }
}
custom.get('/', async (_, res) => {
  res.json(
    await db.customObject.findMany({
      where: { enabled: true },
      select: {
        id: true,
        label: true,
        plural: true,
        navigation: true,
        key: true,
        description: true,
        _count: { select: { records: true } },
      },
      orderBy: { plural: 'asc' },
    }),
  )
})
custom.get('/:id', async (req, res) => {
  const obj = await db.customObject.findUniqueOrThrow({
    where: { id: id.parse(req.params.id), enabled: true },
    include,
  })
  res.json({
    ...obj,
    fields: visible(obj),
    relationships: await definitions(db, obj.id),
  })
})
const params = z.strictObject({
  relation: id.optional(),
  related: id.optional(),
  q: z.string().trim().max(150).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  sort: z.string().max(48).default('updatedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
  field: z.string().max(48).optional(),
  filter: z.string().max(100).optional(),
})
custom.get('/:id/records', async (req, res) => {
  const objectId = id.parse(req.params.id)
  const { q, page, pageSize, sort, order, field, filter, relation, related } =
    params.parse(req.query)
  res.json(
    await db.$transaction(
      async (tx) => {
        const obj = await tx.customObject.findUniqueOrThrow({
          where: { id: objectId, enabled: true },
          include,
        })
        const fields = visible(obj)
        const searchable = fields.filter((f) => f.searchable).map((f) => f.key)
        const conditions = [Prisma.sql`r."objectId"=${objectId}`]
        if (relation || related)
          conditions.push(
            await relationshipFilter(tx, objectId, relation, related),
          )
        if (q) {
          if (!obj.searchable || !searchable.length)
            throw new RecordError('Search is disabled.')
          conditions.push(
            Prisma.sql`(EXISTS (SELECT 1 FROM jsonb_each_text(r."values") AS pair WHERE pair.key IN (${Prisma.join(searchable)}) AND strpos(lower(pair.value),lower(${q}))>0) OR ${relatedName(q)})`,
          )
        }
        if (field !== undefined || filter !== undefined) {
          const f = fields.find((f) => f.key === field)
          if (
            !f ||
            filter === undefined ||
            !(f.kind === 'Checkbox' ? ['true', 'false'] : f.options).includes(
              filter,
            )
          )
            throw new RecordError('Invalid filter.')
          const value =
            f.kind === 'Checkbox'
              ? filter === 'true'
              : f.kind === 'Picklist'
                ? filter
                : [filter]
          conditions.push(
            Prisma.sql`r."values" @> ${JSON.stringify({ [f.key]: value })}::jsonb`,
          )
        }
        if (sort !== 'updatedAt' && !fields.some((f) => f.key === sort))
          throw new RecordError('Invalid sort column.')
        const by =
          sort === 'updatedAt'
            ? Prisma.sql`r."updatedAt"`
            : Prisma.sql`r."values" -> ${sort}::text`
        const direction = order === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`
        const where = Prisma.join(conditions, ' AND ')
        const [{ total }] = await tx.$queryRaw<
          { total: number }[]
        >`SELECT count(*)::int AS total FROM "CrmRecord" r WHERE ${where}`
        const rows = await tx.$queryRaw<
          CrmRecord[]
        >`SELECT r.* FROM "CrmRecord" r WHERE ${where} ORDER BY ${by} ${direction}, r.id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`
        return {
          items: rows.map((r) => project(obj, r)),
          total,
          page,
          pageSize,
        }
      },
      { isolationLevel: 'RepeatableRead' },
    ),
  )
})
custom.get('/:id/records/:record', async (req, res) => {
  const objectId = id.parse(req.params.id)
  const row = await db.crmRecord.findUniqueOrThrow({
    where: {
      id: id.parse(req.params.record),
      objectId,
      object: { enabled: true },
    },
    include: { owner, object: { include } },
  })
  const { object, ...rest } = row
  res.json({ ...project(object, rest), links: await references(db, rest.id) })
})
for (const method of ['post', 'put', 'delete'] as const) {
  const create = method === 'post',
    remove = method === 'delete'
  custom[method](
    create ? '/:id/records' : '/:id/records/:record',
    requirePermission(
      'records.' + (create ? 'create' : remove ? 'delete' : 'update'),
    ),
    async (req, res) => {
      const objectId = id.parse(req.params.id)
      const result = await db.$transaction(async (tx) => {
        const obj = await locked(tx, objectId)
        if (!obj.enabled) throw new RecordError('Object disabled.', 404)
        const old = create
          ? null
          : await tx.crmRecord.findUniqueOrThrow({
              where: {
                id: id.parse('record' in req.params ? req.params.record : null),
                objectId,
              },
            })
        if (remove && old) {
          await beforeDelete(
            tx,
            { actor: res.locals.actor, requestId: res.locals.requestId },
            objectId,
            old.id,
          )
          await tx.crmRecord.delete({ where: { id: old.id } })
          await logChange(
            tx,
            res,
            obj,
            'DELETE',
            old.id,
            'Deleted custom record',
          )
          return null
        }
        const ctx = { actor: res.locals.actor, requestId: res.locals.requestId }
        const saved = await saveCustom(tx, ctx, obj, old, req.body)
        await enqueueRecord(
          tx,
          ctx,
          objectId,
          saved.id,
          saved.values,
          old?.values,
        )
        return saved
      })
      if (remove) return res.sendStatus(204)
      res.status(create ? 201 : 200).json(result)
    },
  )
}
custom.use(customErrors)

export async function saveCustom(
  tx: Tx,
  ctx: Context,
  obj: Metadata & { sequence: number },
  old: CrmRecord | null,
  body: unknown,
) {
  const create = !old,
    objectId = obj.id
  if (!obj.enabled) throw new RecordError('Object disabled.')
  if (
    create &&
    (await tx.relationship.count({
      where: {
        sourceId: objectId,
        enabled: false,
        kind: 'MASTER_DETAIL',
      },
    }))
  )
    throw new RecordError(
      'An administrator must re-enable the master relationship before creating children.',
      409,
    )
  const { values: input, links } = recordInput.parse(body)
  const writable = visible(obj).filter((f) => f.kind !== 'Auto Number')
  if (Object.keys(input).some((key) => !writable.some((f) => f.key === key)))
    throw new RecordError('Unknown or protected field.')
  const values: Values = old ? { ...(old.values as Values) } : {}
  if (create)
    await tx.customObject.update({
      where: { id: objectId },
      data: { sequence: { increment: 1 }, updatedAt: obj.updatedAt },
    })
  for (const f of obj.fields) {
    if (f.kind === 'Auto Number') {
      if (create) values[f.key] = String(obj.sequence + 1).padStart(6, '0')
      continue
    }
    if (!f.enabled) continue
    const raw = Object.hasOwn(input, f.key)
      ? input[f.key]
      : old
        ? values[f.key]
        : f.defaultValue
    const v = normalize(f, raw)
    if (
      f.unique &&
      v !== null &&
      (await tx.crmRecord.findFirst({
        where: {
          objectId,
          id: old ? { not: old.id } : undefined,
          values: { path: [f.key], equals: v },
        },
        select: { id: true },
      }))
    )
      throw new RecordError(f.label + ' must be unique.', 409)
    values[f.key] = v
  }
  const row = old
    ? await tx.crmRecord.update({
        where: { id: old.id },
        data: { values },
        include: { owner },
      })
    : await tx.crmRecord.create({
        data: { objectId, ownerId: ctx.actor.id, values },
        include: { owner },
      })
  const changed = Object.keys(input).filter(
    (key) =>
      !old ||
      JSON.stringify((old.values as Values)[key]) !==
        JSON.stringify(values[key]),
  )
  await logChange(
    tx,
    { locals: ctx },
    obj,
    old ? 'UPDATE' : 'CREATE',
    row.id,
    old ? 'Updated custom record' : 'Created custom record',
    undefined,
    { fields: changed },
  )
  await syncLinks(
    tx,
    { actor: ctx.actor, requestId: ctx.requestId },
    objectId,
    row.id,
    links,
  )
  const refs = await references(tx, row.id)
  await checkRequired(tx, objectId, values, refs)
  return { ...project(obj, row), links: refs }
}
