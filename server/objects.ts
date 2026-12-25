import { Router, type ErrorRequestHandler, type Response } from 'express'
import { Prisma, type CustomObject, type CustomField } from '@prisma/client'
import { z } from 'zod'
import {
  db,
  audit,
  requireAuth,
  requirePermission,
  requireRole,
} from './security'
import { RecordError, id, table, type Tx } from './records'
import {
  kinds,
  fields,
  singular,
  mandatory,
  label,
  optionsFor,
  numeric,
} from '../src/crmFields'
import {
  objectInput,
  objectPatch,
  fieldInput,
  fieldPatch,
  checkField,
  normalize,
} from './definitions'
export const objects = Router()
objects.use(
  requireAuth,
  requireRole('ADMIN'),
  requirePermission('configuration.manage'),
)
export const include = {
  fields: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  _count: { select: { records: true } },
} satisfies Prisma.CustomObjectInclude
export type Metadata = CustomObject & { fields: CustomField[] }
export async function locked(tx: Tx, objectId: string) {
  await tx.$queryRaw`SELECT id FROM "CustomObject" WHERE id=${objectId} FOR UPDATE`
  return tx.customObject.findUniqueOrThrow({ where: { id: objectId }, include })
}
export function logChange(
  tx: Tx,
  res: Pick<Response, 'locals'>,
  object: CustomObject,
  action: 'CREATE' | 'DELETE' | 'UPDATE' | 'CONFIGURATION_CHANGE',
  recordId: string,
  changeSummary: string,
  beforeValues?: Prisma.InputJsonObject,
  afterValues?: Prisma.InputJsonObject,
) {
  return audit(tx, res.locals.requestId, res.locals.actor, {
    module: object.key,
    recordName: object.label,
    recordId,
    action,
    changeSummary,
    beforeValues,
    afterValues,
  })
}

async function checkPlural(tx: Tx, plural: string, except?: string) {
  // Serialize catalog name changes without blocking ordinary catalog reads.
  await tx.$executeRaw`LOCK TABLE "CustomObject" IN SHARE ROW EXCLUSIVE MODE`
  const normalized = plural.toLowerCase().replace(/\s+/g, ' ')
  const builtIn =
    'home|leads|accounts|contacts|opportunities|tasks|calendar|campaigns|cases|reports|dashboards|custom objects|object manager|page layouts|lightning app builder|app builder|form builder|flow builder|setup|user management|audit logs'.split(
      '|',
    )
  const existing = await tx.customObject.findMany({
    select: { id: true, plural: true },
  })
  if (
    builtIn.includes(normalized) ||
    existing.some(
      (o) =>
        o.id !== except &&
        o.plural.toLowerCase().replace(/\s+/g, ' ') === normalized,
    )
  )
    throw new RecordError('Choose a distinct plural label for navigation.', 409)
}
async function standard(key: string) {
  const m = kinds.find((k) => k === key)
  if (!m) throw new RecordError('Unknown standard object.', 404)
  const columns = [
    ...fields[m],
    ...(m === 'opportunities' ? ['expectedRevenue'] : []),
    'id',
    'ownerId',
    'createdAt',
    'updatedAt',
  ]
  return {
    standard: true,
    id: m,
    key: m,
    label: singular[m],
    plural: label(m),
    enabled: true,
    navigation: true,
    searchable: true,
    description: 'Standard CRM object · Protected schema',
    _count: { records: await table(db, m).count({}) },
    fields: columns.map((k) => ({
      id: k,
      key: k,
      label: label(k),
      kind: optionsFor(m, k)
        ? 'Picklist'
        : k.endsWith('Id')
          ? 'Relationship'
          : k.endsWith('At')
            ? 'DateTime'
            : k === 'closeDate'
              ? 'Date'
              : ['amount', 'annualRevenue', 'expectedRevenue'].includes(k)
                ? 'Currency'
                : numeric.includes(k)
                  ? 'Number'
                  : k === 'email'
                    ? 'Email'
                    : k === 'website'
                      ? 'URL'
                      : k === 'phone' || k === 'mobile'
                        ? 'Phone'
                        : k === 'description'
                          ? 'Text Area'
                          : 'Text',
      required: mandatory.includes(k),
      visible: true,
      enabled: true,
    })),
  }
}
objects.get('/', async (_, res) =>
  res.json([
    ...(await Promise.all(kinds.map(standard))),
    ...(await db.customObject.findMany({
      include,
      orderBy: { plural: 'asc' },
    })),
  ]),
)
async function getObject(key: string) {
  if (kinds.some((m) => m === key)) return standard(key)
  return db.customObject.findUniqueOrThrow({
    where: { id: id.parse(key) },
    include,
  })
}
objects.get('/:id', async (req, res) =>
  res.json(await getObject(req.params.id)),
)
objects.get('/:id/fields', async (req, res) =>
  res.json((await getObject(req.params.id)).fields),
)
objects.post('/', async (req, res) => {
  const { nameLabel, nameType, ...data } = objectInput.parse(req.body)
  res.status(201).json(
    await db.$transaction(async (tx) => {
      await checkPlural(tx, data.plural)
      const obj = await tx.customObject.create({
        data: {
          ...data,
          fields: {
            create: {
              key: 'name',
              kind: nameType,
              label: nameLabel,
              required: true,
              searchable: true,
              unique: nameType === 'Auto Number',
            },
          },
        },
        include,
      })
      await logChange(
        tx,
        res,
        obj,
        'CREATE',
        obj.id,
        'Created custom object with ' + nameType + ' record name',
      )
      return obj
    }),
  )
})
// Zod includes nested defaults in partial parses. Persist only submitted keys.
function submitted<T extends object>(parsed: T, body: object): Partial<T> {
  return Object.fromEntries(
    Object.entries(parsed).filter(([k]) => Object.hasOwn(body, k)),
  ) as Partial<T>
}
objects.patch('/:id', async (req, res) => {
  const objectId = id.parse(req.params.id)
  const { nameLabel, ...data } = submitted(
    objectPatch.parse(req.body),
    req.body,
  )
  if (!nameLabel && !Object.keys(data).length)
    throw new RecordError('Choose a setting to change.')
  res.json(
    await db.$transaction(async (tx) => {
      if (data.plural) await checkPlural(tx, data.plural, objectId)
      const old = await locked(tx, objectId)
      if (
        data.enabled === false &&
        (await tx.relationship.count({
          where: { targetId: objectId, enabled: true, required: true },
        }))
      )
        throw new RecordError(
          'Disable required incoming relationships first.',
          409,
        )
      if (nameLabel)
        await tx.customField.update({
          where: { objectId_key: { objectId, key: 'name' } },
          data: { label: nameLabel },
        })
      const result = await tx.customObject.update({
        where: { id: objectId },
        data: { ...data, updatedAt: new Date() },
        include,
      })
      const flags = (o: CustomObject) => ({
        label: o.label,
        plural: o.plural,
        enabled: o.enabled,
        navigation: o.navigation,
        reports: o.reports,
        searchable: o.searchable,
      })
      await logChange(
        tx,
        res,
        result,
        'CONFIGURATION_CHANGE',
        objectId,
        old.enabled !== result.enabled
          ? result.enabled
            ? 'Enabled object'
            : 'Disabled object'
          : 'Updated object settings: ' + Object.keys(req.body).join(', '),
        flags(old),
        flags(result),
      )
      return result
    }),
  )
})
for (const method of ['post', 'patch'] as const) {
  const edit = method === 'patch'
  objects[method](
    edit ? '/:id/fields/:field' : '/:id/fields',
    async (req, res) => {
      const objectId = id.parse(req.params.id)
      res.status(edit ? 200 : 201).json(
        await db.$transaction(
          async (tx) => {
            const obj = await locked(tx, objectId)
            const old = edit
              ? await tx.customField.findUniqueOrThrow({
                  where: {
                    id: id.parse(
                      'field' in req.params ? req.params.field : null,
                    ),
                    objectId,
                  },
                })
              : null
            if (old?.key === 'name')
              throw new RecordError(
                'Edit the record name label through object settings.',
                403,
              )
            if (!old && obj.fields.length >= 100)
              throw new RecordError('Maximum 100 fields per object.')
            const patch = old
              ? submitted(fieldPatch.parse(req.body), req.body)
              : {}
            if (old && !Object.keys(patch).length)
              throw new RecordError('Choose a field setting to change.')
            const f = old ? { ...old, ...patch } : fieldInput.parse(req.body)
            if (
              !old &&
              (await tx.relationship.count({
                where: { sourceId: objectId, key: f.key },
              }))
            )
              throw new RecordError(
                'A relationship already uses this API name.',
                409,
              )
            const initial = checkField(f)
            if (f.kind === 'Auto Number' && old) patch.unique = true
            const data = {
              ...f,
              unique: f.kind === 'Auto Number' || f.unique,
              defaultValue: initial,
            }
            const saved = old
              ? await tx.customField.update({
                  where: { id: old.id },
                  data: { ...patch, defaultValue: initial },
                })
              : await tx.customField.create({ data: { ...data, objectId } })
            if (
              (saved.enabled || saved.kind === 'Auto Number') &&
              obj._count.records
            ) {
              const seen = new Set<string>()
              const rows = await tx.crmRecord.findMany({
                where: { objectId },
                select: { id: true, values: true },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              })
              for (const [i, row] of rows.entries()) {
                const vals = row.values as Prisma.JsonObject
                let v = vals[saved.key]
                if (
                  v == null &&
                  (!old ||
                    saved.required ||
                    !old.enabled ||
                    saved.kind === 'Auto Number')
                ) {
                  v =
                    saved.kind === 'Auto Number'
                      ? String(i + 1).padStart(6, '0')
                      : saved.defaultValue
                  if (v != null)
                    await tx.crmRecord.update({
                      where: { id: row.id },
                      data: { values: { ...vals, [saved.key]: v } },
                    })
                }
                const parsed = normalize(saved, v)
                if (saved.unique && parsed != null) {
                  const token = JSON.stringify(parsed)
                  if (seen.has(token))
                    throw new RecordError(
                      'Existing values would violate uniqueness.',
                      409,
                    )
                  seen.add(token)
                }
              }
            }
            await tx.customObject.update({
              where: { id: objectId },
              data: { updatedAt: new Date() },
            })
            const flags = (f: CustomField) => ({
              label: f.label,
              key: f.key,
              kind: f.kind,
              required: f.required,
              unique: f.unique,
              visible: f.visible,
              enabled: f.enabled,
              searchable: f.searchable,
            })
            await logChange(
              tx,
              res,
              obj,
              old ? 'CONFIGURATION_CHANGE' : 'CREATE',
              saved.id,
              (!old
                ? 'Created'
                : old.enabled !== saved.enabled
                  ? saved.enabled
                    ? 'Enabled'
                    : 'Disabled'
                  : 'Updated') +
                ' field ' +
                saved.key,
              old ? flags(old) : undefined,
              flags(saved),
            )
            return saved
          },
          { timeout: 20000 },
        ),
      )
    },
  )
}
export const customErrors: ErrorRequestHandler = (err, _req, res, next) => {
  if (err instanceof RecordError)
    return res.status(err.status).json({ error: err.message })
  if (err instanceof z.ZodError) {
    const issue = err.issues[0]
    return res.status(400).json({
      error: (issue.path.join('.') || 'Input') + ' — ' + issue.message,
    })
  }
  if (['P2003', 'P2034'].includes(err.code))
    return res
      .status(409)
      .json({ error: 'Linked record conflict. Review references and retry.' })
  if (err.code === 'P2002')
    return res.status(409).json({ error: 'API name already exists.' })
  if (err.code === 'P2025')
    return res
      .status(404)
      .json({ error: 'Object, field or record unavailable.' })
  next(err)
}
objects.use(customErrors)
