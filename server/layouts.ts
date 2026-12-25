import { Router, type Response, type ErrorRequestHandler } from 'express'
import { z } from 'zod'
import {
  db,
  requireAuth,
  requirePermission,
  requireRole,
  audit,
} from './security'
import { RecordError, id, type Tx } from './records'
import { customErrors } from './objects'
import { definitions } from './links'
import { native } from '../src/relations'
import { fields, mandatory, label, optionsFor, numeric } from '../src/crmFields'
import { placement, type FieldInfo, type Section } from '../src/layoutTypes'

const title = z.string().trim().min(1).max(80)
const flag = z.boolean()
const column = z.number().int().min(1).max(2)
const schema = z.strictObject({
  name: title,
  active: flag,
  isDefault: flag,
  sections: z
    .array(
      z.strictObject({
        title,
        columns: column,
        fields: z
          .array(
            z.strictObject({
              key: title,
              label: z.string().trim().max(80),
              required: flag,
              visible: flag,
              readOnly: flag,
              column,
            }),
          )
          .max(500),
      }),
    )
    .min(1)
    .max(60),
})
const version = z.number().int().positive()
const object = z
  .string()
  .refine((v) => native(v) || id.safeParse(v).success, 'Invalid object')
const include = {
  sections: {
    orderBy: { position: 'asc' },
    include: { fields: { orderBy: { position: 'asc' } } },
  },
} as const
function clean(sections: Section[]): Section[] {
  return sections.map(({ title, columns, fields }) => ({
    title,
    columns,
    fields: fields.map(
      ({ key, label, required, readOnly, visible, column }) => ({
        key,
        label,
        required,
        readOnly,
        visible,
        column,
      }),
    ),
  }))
}
async function catalog(tx: Tx, key: string): Promise<FieldInfo[]> {
  if (native(key))
    return fields[key].map((k) => ({
      key: k,
      label: label(k),
      required: mandatory.includes(k),
      kind: optionsFor(key, k)
        ? 'Picklist'
        : k.endsWith('Id')
          ? 'Lookup'
          : k === 'email'
            ? 'Email'
            : k === 'website'
              ? 'URL'
              : k === 'closeDate'
                ? 'Date'
                : k === 'description'
                  ? 'Text Area'
                  : numeric.includes(k)
                    ? 'Number'
                    : 'Text',
    }))
  const obj = await tx.customObject.findUniqueOrThrow({
    where: { id: key, enabled: true },
    select: {
      fields: {
        where: { visible: true, enabled: true },
        orderBy: { createdAt: 'asc' },
        select: { key: true, label: true, kind: true, required: true },
      },
    },
  })
  return [
    ...obj.fields,
    ...(await definitions(tx, key)).map((r) => ({
      key: 'link:' + r.key,
      label: r.label,
      kind: r.kind === 'LOOKUP' ? 'Lookup' : 'Master-Detail',
      required: r.required,
    })),
  ]
}
function validate(sections: Section[], info: FieldInfo[]) {
  const remaining = new Map(info.map((f) => [f.key, f]))
  let count = 0
  for (const s of sections) {
    if (!s.fields.some((f) => f.visible))
      throw new RecordError('Add a visible field to ' + s.title + '.')
    for (const f of s.fields) {
      const meta = remaining.get(f.key)
      if (!meta)
        throw new RecordError('Duplicate or unavailable field: ' + f.key)
      remaining.delete(f.key)
      if (++count > 500 || f.column > s.columns)
        throw new RecordError('Invalid placement or too many fields.')
      if (meta.required && !f.required)
        throw new RecordError(meta.label + ' must remain required.')
      if (meta.kind === 'Auto Number' && !f.readOnly)
        throw new RecordError('Auto numbers must stay read-only.')
      if (
        f.required &&
        (!f.visible || f.readOnly) &&
        meta.kind !== 'Auto Number'
      )
        throw new RecordError(meta.label + ' must be visible and editable.')
    }
  }
  for (const f of remaining.values())
    if (f.required && f.kind !== 'Auto Number')
      throw new RecordError('Add required field ' + f.label + '.')
}
// Reconcile later Object Manager changes without exposing disabled fields.
async function applicable(tx: Tx, key: string) {
  const layout = await tx.pageLayout.findUnique({
    where: { defaultFor: key },
    include,
  })
  if (!layout) return null
  const info = await catalog(tx, key)
  const remaining = new Map(info.map((f) => [f.key, f]))
  const sections = clean(layout.sections)
  for (const s of sections)
    s.fields = s.fields.filter((f) => {
      const meta = remaining.get(f.key)
      if (!meta) return false
      remaining.delete(f.key)
      if (meta.required && meta.kind !== 'Auto Number') {
        f.required = true
        f.visible = true
        f.readOnly = false
      }
      return f.visible
    })
  const missing = [...remaining.values()].filter(
    (f) => f.required && f.kind !== 'Auto Number',
  )
  if (missing.length)
    sections.push({
      title: 'Required fields',
      columns: 1,
      fields: missing.map((f) => placement(f)),
    })
  return sections.filter((s) => s.fields.length)
}
export async function checkRequired(
  tx: Tx,
  key: string,
  values: Record<string, unknown>,
  links: Record<string, unknown> = {},
) {
  for (const s of (await applicable(tx, key)) ?? [])
    for (const f of s.fields) {
      if (!f.required || f.readOnly) continue
      const v = f.key.startsWith('link:')
        ? links[f.key.slice(5)]
        : values[f.key]
      if (
        v == null ||
        (typeof v === 'string' && !v.trim()) ||
        (Array.isArray(v) && !v.length)
      )
        throw new RecordError(
          (f.label || label(f.key)) + ' is required by the page layout.',
        )
    }
}
export const layouts = Router()
layouts.use(requireAuth, requirePermission('records.read'))
layouts.get('/effective/:key', async (req, res) => {
  res.json({ sections: await applicable(db, object.parse(req.params.key)) })
})
layouts.use(requireRole('ADMIN'), requirePermission('configuration.manage'))
layouts.get('/', async (_, res) => {
  res.json(
    await db.pageLayout.findMany({ include, orderBy: { updatedAt: 'desc' } }),
  )
})
layouts.get('/fields/:key', async (req, res) => {
  res.json(await catalog(db, object.parse(req.params.key)))
})
function log(
  tx: Tx,
  res: Response,
  row: { id: string; name: string; objectKey: string },
  changeSummary: string,
  action: 'CREATE' | 'DELETE' | 'CONFIGURATION_CHANGE' = 'CONFIGURATION_CHANGE',
) {
  return audit(tx, res.locals.requestId, res.locals.actor, {
    module: 'Page Layouts',
    recordId: row.id,
    recordName: row.name,
    action,
    changeSummary: changeSummary + ' · ' + row.objectKey,
  })
}
layouts.post('/', async (req, res) => {
  const input = schema.extend({ objectKey: object }).parse(req.body)
  res.status(201).json(await persist(res, input.objectKey, input))
})
layouts.put('/:id', async (req, res) => {
  const input = schema.extend({ version }).parse(req.body)
  res.json(
    await persist(res, '', input, id.parse(req.params.id), input.version),
  )
})
layouts.post('/:id/clone', async (req, res) => {
  const input = z.strictObject({ name: title, version }).parse(req.body)
  res
    .status(201)
    .json(
      await persist(
        res,
        '',
        undefined,
        id.parse(req.params.id),
        input.version,
        input.name,
      ),
    )
})
async function persist(
  res: Response,
  key: string,
  input?: z.infer<typeof schema>,
  source?: string,
  revision?: number,
  clone?: string,
) {
  return db.$transaction(
    async (tx) => {
      const old = source
        ? await tx.pageLayout.findUniqueOrThrow({
            where: { id: source },
            include,
          })
        : null
      if (old && old.version !== revision)
        throw new RecordError('Layout changed. Reload before saving.', 409)
      const objectKey = old?.objectKey ?? key
      const { name, active, isDefault, sections } = input ?? {
        name: clone!,
        active: false,
        isDefault: false,
        sections: clean(old!.sections),
      }
      if (isDefault && !active)
        throw new RecordError('Activate the layout before assigning it.')
      // An unchanged definition may be retired even after its object was disabled.
      const retiring =
        old &&
        !clone &&
        !isDefault &&
        (!active || !!old.defaultFor) &&
        old.name === name &&
        JSON.stringify(clean(old.sections)) === JSON.stringify(clean(sections))
      if (!retiring) validate(sections, await catalog(tx, objectKey))
      if (isDefault)
        await tx.pageLayout.updateMany({
          where: {
            defaultFor: objectKey,
            ...(old ? { id: { not: old.id } } : {}),
          },
          data: { defaultFor: null, version: { increment: 1 } },
        })
      const data = {
        name,
        active,
        defaultFor: isDefault ? objectKey : null,
        sections: {
          create: sections.map(({ title, columns, fields }, position) => ({
            title,
            columns,
            position,
            fields: {
              create: fields.map((f, position) => ({ ...f, position })),
            },
          })),
        },
      }
      const editing = old && !clone
      if (editing)
        await tx.layoutSection.deleteMany({ where: { layoutId: old.id } })
      const row = editing
        ? await tx.pageLayout.update({
            where: { id: old.id, version: revision },
            data: { ...data, version: { increment: 1 } },
            include,
          })
        : await tx.pageLayout.create({
            data: {
              ...data,
              objectKey,
              customId: native(objectKey) ? null : objectKey,
            },
            include,
          })
      await log(
        tx,
        res,
        row,
        editing
          ? 'Updated layout'
          : clone
            ? 'Cloned layout from ' + old!.id
            : 'Created layout',
        editing ? 'CONFIGURATION_CHANGE' : 'CREATE',
      )
      if (editing && active !== old.active)
        await log(
          tx,
          res,
          row,
          active ? 'Activated layout' : 'Deactivated layout',
        )
      if (Boolean(editing && old.defaultFor) !== isDefault)
        await log(
          tx,
          res,
          row,
          isDefault ? 'Changed default layout' : 'Restored built-in default',
        )
      return row
    },
    { isolationLevel: 'Serializable' },
  )
}
layouts.delete('/:id', async (req, res) => {
  const revision = version.parse(Number(req.query.version))
  await db.$transaction(async (tx) => {
    const row = await tx.pageLayout.findUniqueOrThrow({
      where: { id: id.parse(req.params.id) },
    })
    if (row.defaultFor || row.active || row.version !== revision)
      throw new RecordError(
        'Reload and deactivate this layout before deleting.',
        409,
      )
    await tx.pageLayout.delete({ where: { id: row.id, version: revision } })
    await log(tx, res, row, 'Deleted layout', 'DELETE')
  })
  res.sendStatus(204)
})
const conflict: ErrorRequestHandler = (err, _req, res, next) => {
  if (err.code === 'P2002')
    return res.status(409).json({
      error: 'Layout name or default already in use. Reload and retry.',
    })
  next(err)
}
layouts.use(conflict, customErrors)
