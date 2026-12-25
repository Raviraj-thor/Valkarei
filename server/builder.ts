import { reference } from './links'
import { Router, type Response } from 'express'
import { z } from 'zod'
import {
  db,
  requireAuth,
  requireRole,
  requirePermission,
  audit,
  profile,
} from './security'
import { customErrors } from './objects'
import { id, RecordError, type Tx } from './records'
import { native } from '../src/relations'
import { definition, sources, validatePage } from './builderSchema'
import type { Blueprint } from '../src/builderModel'
export const builder = Router()
const pageInclude = {
  modifier: { select: { name: true } },
  releases: {
    select: { version: true, activatedAt: true },
    orderBy: { version: 'desc' },
  },
} as const
const revision = z.number().int().positive()
const versioned = z.strictObject({ version: revision })
const save = z.strictObject({
  page: definition,
  activate: z.boolean().default(false),
})
builder.use(requireAuth, requirePermission('records.read'))
builder.get('/sources', async (_, res) => {
  res.json(await sources(db))
})
builder.get('/live', async (_, res) => {
  const actor = profile(res.locals.actor)
  const admin = actor.role === 'ADMIN'
  const rows = await db.builderPage.findMany({
    where: { slot: { not: null } },
    select: {
      id: true,
      slot: true,
      liveVersion: true,
      releases: {
        take: 1,
        orderBy: { version: 'desc' },
        select: { snapshot: true, version: true },
      },
    },
  })
  const catalog = rows.length ? await sources(db) : []
  const live = []
  for (const row of rows) {
    const release = row.releases[0]
    if (!release || release.version !== row.liveVersion) continue
    const parsed = definition.safeParse(release.snapshot)
    if (!parsed.success) continue
    const page = parsed.data
    if (page.audience !== 'All' && admin !== (page.audience === 'Admin'))
      continue
    try {
      validatePage(page, catalog, true)
    } catch (e) {
      if (e instanceof RecordError) continue
      throw e
    }
    const allowed = new Set(
      page.blocks
        .filter(
          (b) =>
            b.visibility === 'All' ||
            (b.visibility === 'Admin' && admin) ||
            (b.visibility === 'Writers' &&
              actor.permissions.includes('records.update')),
        )
        .map((b) => b.id),
    )
    const nodes = new Map(page.blocks.map((b) => [b.id, b]))
    page.blocks = page.blocks.filter((b) => {
      let key = b.id
      while (key) {
        if (!allowed.has(key)) return false
        key = nodes.get(key)!.parent
      }
      return true
    })
    if (page.blocks.length) live.push({ id: row.id, slot: row.slot, page })
  }
  res.json(live)
})
builder.get('/activity/:object/:id', async (req, res) => {
  const object = req.params.object,
    recordId = id.parse(req.params.id)
  if (!native(object)) id.parse(object)
  await reference(db, object, recordId)
  const scope = native(object)
    ? object
    : (
        await db.customObject.findUniqueOrThrow({
          where: { id: object, enabled: true },
        })
      ).key
  res.json(
    await db.auditLog.findMany({
      where: {
        recordId,
        module: { in: [scope, object] },
        action: { in: ['CREATE', 'UPDATE', 'LEAD_CONVERSION'] },
      },
      orderBy: { timestamp: 'desc' },
      take: 15,
      select: { action: true, timestamp: true, id: true },
    }),
  )
})
builder.use(requireRole('ADMIN'), requirePermission('configuration.manage'))
builder.get('/', async (_, res) => {
  res.json(
    await db.builderPage.findMany({
      orderBy: { updatedAt: 'desc' },
      include: pageInclude,
    }),
  )
})
builder.get('/:id', async (req, res) => {
  res.json(
    await db.builderPage.findUniqueOrThrow({
      where: { id: id.parse(req.params.id) },
      include: pageInclude,
    }),
  )
})
builder.post('/preview', async (req, res) => {
  res.json(validatePage(definition.parse(req.body), await sources(db), true))
})
const write = <T>(fn: (tx: Tx) => Promise<T>) =>
  db.$transaction(fn, { isolationLevel: 'Serializable' })
function event(
  tx: Tx,
  res: Response,
  row: { id: string; name: string },
  changeSummary: string,
  action:
    | 'CREATE'
    | 'CONFIGURATION_CHANGE'
    | 'DELETE'
    | 'UPDATE' = 'CONFIGURATION_CHANGE',
) {
  return audit(tx, res.locals.requestId, res.locals.actor, {
    action,
    module: 'App Builder',
    recordName: row.name,
    recordId: row.id,
    changeSummary,
  })
}
async function current(tx: Tx, key: string, version: number) {
  const row = await tx.builderPage.findUniqueOrThrow({
    where: { id: id.parse(key) },
  })
  if (row.version !== version)
    throw new RecordError('Page changed. Reopen the latest version.', 409)
  return row
}
async function publish(
  tx: Tx,
  res: Response,
  row: { id: string; version: number; name: string; slot: string | null },
  p: Blueprint,
) {
  const slot =
    p.kind +
    ':' +
    (p.kind === 'HOME' ? p.audience : p.kind === 'APP' ? row.id : p.target)
  const user = res.locals.actor.id
  const other = await tx.builderPage.findUnique({ where: { slot } })
  if (other && other.id !== row.id) {
    await tx.builderPage.update({
      where: { id: other.id },
      data: {
        liveVersion: null,
        slot: null,
        version: { increment: 1 },
        modifiedBy: user,
      },
    })
    await event(tx, res, other, 'Page deactivated · replaced on ' + slot)
    await event(tx, res, other, 'Assignment removed · ' + slot)
  }
  const version = row.version + 1
  await tx.builderRelease.create({
    data: { pageId: row.id, version, snapshot: p, activatedBy: user },
  })
  const result = await tx.builderPage.update({
    where: { id: row.id },
    data: { version, slot, liveVersion: version, modifiedBy: user },
    include: pageInclude,
  })
  await event(tx, res, row, 'Page activated · v' + version)
  if (row.slot !== slot || p.kind === 'APP')
    await event(
      tx,
      res,
      row,
      'Assignment changed · ' + slot + ' · ' + p.audience,
    )
  return result
}
async function create(
  tx: Tx,
  res: Response,
  p: Blueprint,
  activate: boolean,
  from?: string,
) {
  validatePage(p, await sources(tx), activate)
  const user = res.locals.actor.id
  const row = await tx.builderPage.create({
    data: {
      name: p.name,
      kind: p.kind,
      target: p.target || null,
      customId: p.target && !native(p.target) ? p.target : null,
      createdBy: user,
      modifiedBy: user,
      draft: p,
    },
    include: pageInclude,
  })
  await event(
    tx,
    res,
    row,
    from ? 'Page cloned from ' + from : 'Page created',
    'CREATE',
  )
  return activate ? publish(tx, res, row, p) : row
}
builder.post('/', async (req, res) => {
  const { page, activate } = save.parse(req.body)
  res.status(201).json(await write((tx) => create(tx, res, page, activate)))
})
builder.put('/:id', async (req, res) => {
  const { page, version, activate } = save
    .extend({ version: revision })
    .parse(req.body)
  res.json(
    await write(async (tx) => {
      const old = await current(tx, req.params.id, version)
      if (old.kind !== page.kind || old.target !== (page.target || null))
        throw new RecordError('Page type and object cannot change.')
      validatePage(page, await sources(tx), activate)
      const row = await tx.builderPage.update({
        where: { id: old.id },
        data: {
          draft: page,
          name: page.name,
          version: { increment: 1 },
          modifiedBy: res.locals.actor.id,
        },
        include: pageInclude,
      })
      await event(tx, res, row, 'Page updated · v' + row.version, 'UPDATE')
      return activate ? publish(tx, res, row, page) : row
    }),
  )
})
builder.post('/:id/clone', async (req, res) => {
  const { name, version } = versioned
    .extend({ name: z.string().trim().min(1).max(90) })
    .parse(req.body)
  res.status(201).json(
    await write(async (tx) => {
      const old = await current(tx, req.params.id, version)
      return create(
        tx,
        res,
        { ...definition.parse(old.draft), name },
        false,
        old.id,
      )
    }),
  )
})
builder.post('/:id/restore', async (req, res) => {
  const { version, release } = versioned
    .extend({ release: revision })
    .parse(req.body)
  res.json(
    await write(async (tx) => {
      const row = await current(tx, req.params.id, version)
      const old = await tx.builderRelease.findUniqueOrThrow({
        where: { pageId_version: { pageId: row.id, version: release } },
      })
      const draft = validatePage(
        definition.parse(old.snapshot),
        await sources(tx),
      )
      await event(
        tx,
        res,
        row,
        'Page version restored · v' + release + ' to draft',
      )
      return tx.builderPage.update({
        where: { id: row.id },
        data: {
          draft,
          name: draft.name,
          modifiedBy: res.locals.actor.id,
          version: { increment: 1 },
        },
        include: pageInclude,
      })
    }),
  )
})
builder.post('/:id/activate', async (req, res) => {
  const { version } = versioned.parse(req.body)
  res.json(
    await write(async (tx) => {
      const row = await current(tx, req.params.id, version)
      return publish(
        tx,
        res,
        row,
        validatePage(definition.parse(row.draft), await sources(tx), true),
      )
    }),
  )
})
builder.post('/:id/deactivate', async (req, res) => {
  const { version } = versioned.parse(req.body)
  res.json(
    await write(async (tx) => {
      const row = await current(tx, req.params.id, version)
      if (!row.slot) throw new RecordError('Page is not active.', 409)
      await event(tx, res, row, 'Page deactivated')
      await event(tx, res, row, 'Assignment removed · ' + row.slot)
      return tx.builderPage.update({
        where: { id: row.id },
        data: {
          slot: null,
          liveVersion: null,
          version: { increment: 1 },
          modifiedBy: res.locals.actor.id,
        },
        include: pageInclude,
      })
    }),
  )
})
builder.delete('/:id', async (req, res) => {
  const version = revision.parse(Number(req.query.version))
  await write(async (tx) => {
    const row = await current(tx, req.params.id, version)
    if (row.slot) throw new RecordError('Deactivate before deleting.', 409)
    await tx.builderPage.delete({ where: { id: row.id } })
    await event(tx, res, row, 'Page deleted', 'DELETE')
  })
  res.sendStatus(204)
})
builder.use(customErrors)
