import { Router, type Response } from 'express'
import { z } from 'zod'
import {
  audit,
  db,
  profile,
  requireAuth,
  requirePermission,
  type Actor,
} from './security'
import { customErrors } from './objects'
import { RecordError, id, type Tx } from './records'
import { native } from '../src/relations'
import { definition, board, models, check, query, csv } from './reportQuery'
import type { Plan, Board } from '../src/analyticsModel'
export const analytics = Router()
analytics.use(requireAuth, requirePermission('records.read'))
const people = {
  creator: { select: { name: true, id: true } },
  modifier: { select: { name: true } },
}
const version = z.number().int().positive()
function deny(): never {
  throw new RecordError('Access denied.', 403)
}
function guard(res: Response) {
  const actor: Actor = res.locals.actor,
    user = profile(actor),
    admin =
      user.role === 'ADMIN' && user.permissions.includes('configuration.manage')
  const write =
    admin ||
    (user.role === 'EDITOR' && user.permissions.includes('records.create'))
  const audience = { in: ['All', user.role] }
  const reports = admin ? {} : { OR: [{ audience }, { creatorId: user.id }] }
  const boards = admin ? {} : { active: true, audience }
  const log = (tx: Tx, key: string, message: string) =>
    audit(tx, res.locals.requestId, actor, {
      module: message.startsWith('Report') ? 'Reports' : 'Dashboards',
      recordId: key,
      action: 'CONFIGURATION_CHANGE',
      changeSummary: message,
    })
  return { admin, write, user, reports, boards, log }
}
const transaction = <T>(fn: (tx: Tx) => Promise<T>) =>
  db.$transaction(fn, { isolationLevel: 'Serializable', timeout: 15000 })
const paging = z.strictObject({
  page: z.number().int().min(1).max(10000).default(1),
  size: z.number().int().min(1).max(100).default(25),
})
analytics.get('/', async (_, res) => {
  const { admin, write, user, reports, boards } = guard(res)
  const list = await models(db)
  const rows = await db.report.findMany({
    where: reports,
    include: {
      ...people,
      views: { where: { userId: user.id }, select: { viewedAt: true } },
    },
    orderBy: { updatedAt: 'desc' },
  })
  const available = rows.filter((r) => {
    try {
      check(definition.parse(r.definition), list)
      return true
    } catch {
      return false
    }
  })
  const dashboards = await db.dashboard.findMany({
    where: boards,
    include: { ...people, widgets: { orderBy: { position: 'asc' } } },
    orderBy: { updatedAt: 'desc' },
  })
  res.json({
    admin,
    write,
    userId: user.id,
    role: user.role,
    sources: list,
    reports: admin ? rows : available,
    boards: dashboards
      .filter(
        (b) =>
          admin ||
          b.widgets.every((w) => available.some((r) => r.id === w.reportId)),
      )
      .map((b) => ({
        ...b,
        default: !!b.defaultFor,
        widgets: b.widgets.map((w) => w.config),
      })),
  })
})
analytics.post('/preview', async (req, res) => {
  if (!guard(res).write) deny()
  const p = definition.parse(req.body.definition),
    { page, size } = paging.parse(req.body.paging ?? {})
  res.json(
    await transaction(async (tx) => query(tx, await models(tx), p, page, size)),
  )
})
analytics.post('/reports', async (req, res) => {
  const { admin, write, user, log } = guard(res)
  if (!write) deny()
  const p = definition.parse(req.body.definition)
  if (!admin && p.audience !== 'Private') deny()
  res.status(req.body.id ? 200 : 201).json(
    await transaction(async (tx) => {
      const list = await models(tx)
      check(p, list)
      const data = {
        name: p.name,
        audience: p.audience,
        target: p.target,
        customId: native(p.target) ? null : p.target,
        definition: p,
        modifierId: user.id,
      }
      const key = req.body.id ? id.parse(req.body.id) : null
      if (key) {
        const prev = await tx.report.findUniqueOrThrow({
          where: { id: key, version: version.parse(req.body.version) },
          include: { widgets: { include: { board: true } } },
        })
        if (
          !admin &&
          (prev.creatorId !== user.id ||
            prev.audience !== 'Private' ||
            !user.permissions.includes('records.update'))
        )
          deny()
        for (const w of prev.widgets) {
          if (!covers(p, w.board.audience))
            throw new RecordError(
              'Dashboard assignment requires this report audience.',
              409,
            )
          check(p, list, w.config as unknown as Board['widgets'][number])
        }
      }
      const saved = key
        ? await tx.report.update({
            where: { id: key },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.report.create({ data: { ...data, creatorId: user.id } })

      await log(tx, saved.id, key ? 'Report Updated' : 'Report Created')
      return saved
    }),
  )
})
for (const op of ['run', 'csv'])
  analytics.post('/reports/:id/' + op, async (req, res) => {
    const { reports, user, log } = guard(res),
      key = id.parse(req.params.id),
      { page, size } = paging.parse(req.body ?? {})
    const value = await transaction(async (tx) => {
      const row = await tx.report.findFirst({ where: { ...reports, id: key } })
      if (!row) return deny()
      const result = await query(
        tx,
        await models(tx),
        definition.parse(row.definition),
        op === 'csv' ? 1 : page,
        op === 'csv' ? 10000 : size,
      )
      await tx.reportView.upsert({
        where: { userId_reportId: { userId: user.id, reportId: key } },
        create: { userId: user.id, reportId: key },
        update: { viewedAt: new Date() },
      })
      await log(tx, key, op === 'csv' ? 'Report Exported' : 'Report Executed')
      return op === 'csv' ? csv(result) : result
    })
    if (typeof value === 'string')
      res.attachment('report.csv').type('text/csv').send(value)
    else res.json(value)
  })
function covers(p: Plan, a: string) {
  return p.audience === 'All' || p.audience === a || a === 'ADMIN'
}
async function verified(tx: Tx, b: Board) {
  const list = await models(tx)
  const reports = await tx.report.findMany({
    where: { id: { in: b.widgets.map((w) => w.reportId) } },
  })
  const plans = b.widgets.map((w) => {
    const report = reports.find((r) => r.id === w.reportId)
    if (!report) throw new RecordError('Choose an available report.')
    const p = definition.parse(report.definition)
    if (!covers(p, b.audience))
      throw new RecordError('Share the source report with this audience first.')
    check(p, list, w)
    return p
  })
  return { list, plans }
}
analytics.post('/boards', async (req, res) => {
  const { admin, user, log } = guard(res)
  if (!admin) deny()
  const b = board.parse(req.body.board),
    key = req.body.id ? id.parse(req.body.id) : null
  if (b.default && !b.active)
    throw new RecordError('Activate before setting a default.')
  res.status(key ? 200 : 201).json(
    await transaction(async (tx) => {
      await verified(tx, b)
      const prior = key
        ? await tx.dashboard.findUniqueOrThrow({
            where: { id: key, version: version.parse(req.body.version) },
          })
        : null
      if (b.default) {
        const old = await tx.dashboard.findUnique({
          where: { defaultFor: b.audience },
        })
        if (old && old.id !== key) {
          await tx.dashboard.update({
            where: { id: old.id },
            data: {
              defaultFor: null,
              modifierId: user.id,
              version: { increment: 1 },
            },
          })
          await log(tx, old.id, 'Dashboard Assignment Changed')
        }
      }
      const data = {
        name: b.name,
        kind: b.kind,
        active: b.active,
        audience: b.audience,
        defaultFor: b.default ? b.audience : null,
        modifierId: user.id,
      }
      const row = key
        ? await tx.dashboard.update({
            where: { id: key },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.dashboard.create({ data: { ...data, creatorId: user.id } })
      if (key) await tx.dashboardWidget.deleteMany({ where: { boardId: key } })
      await tx.dashboardWidget.createMany({
        data: b.widgets.map((config, position) => ({
          boardId: row.id,
          position,
          reportId: config.reportId,
          config,
        })),
      })
      await log(tx, row.id, key ? 'Dashboard Updated' : 'Dashboard Created')
      if (
        prior?.audience !== row.audience ||
        prior?.active !== row.active ||
        prior?.defaultFor !== row.defaultFor
      )
        await log(tx, row.id, 'Dashboard Assignment Changed')
      return row
    }),
  )
})
analytics.post('/dashboard', async (req, res) => {
  const { admin, boards, reports, log } = guard(res)
  res.json(
    await transaction(async (tx) => {
      let b: Board
      if (req.body.id) {
        const row = await tx.dashboard.findFirst({
          where: { ...boards, id: id.parse(req.body.id) },
          include: { widgets: { orderBy: { position: 'asc' } } },
        })
        if (!row) return deny()
        b = board.parse({
          name: row.name,
          kind: row.kind,
          active: row.active,
          audience: row.audience,
          default: !!row.defaultFor,
          widgets: row.widgets.map((w) => w.config),
        })
      } else {
        if (!admin) deny()
        b = board.parse(req.body.board)
      }
      const { list, plans } = await verified(tx, b)
      const results = []
      const cache = new Map<string, Record<string, unknown>[]>()
      const logged = new Set<string>()
      for (const [i, w] of b.widgets.entries()) {
        if (!logged.has(w.reportId)) {
          if (
            !(await tx.report.count({ where: { ...reports, id: w.reportId } }))
          )
            deny()
          if (req.body.id) await log(tx, w.reportId, 'Report Executed')
          logged.add(w.reportId)
        }
        results.push(await query(tx, list, plans[i], 1, 8, w, cache))
      }
      return results
    }),
  )
})
for (const path of ['reports', 'boards'])
  analytics.delete('/' + path + '/:id', async (req, res) => {
    const { admin, log } = guard(res)
    if (!admin) deny()
    const where = {
      id: id.parse(req.params.id),
      version: version.parse(req.body.version),
    }
    await transaction(async (tx) => {
      if (path === 'reports') await tx.report.delete({ where })
      else await tx.dashboard.delete({ where })
      await log(
        tx,
        where.id,
        path === 'reports' ? 'Report Deleted' : 'Dashboard Deleted',
      )
    })
    res.sendStatus(204)
  })
analytics.use(customErrors)
