import { Router } from 'express'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import {
  db,
  requireAuth,
  requirePermission,
  requireRole,
  type Actor,
} from './security'
import { id, RecordError, type Tx } from './records'
import { customErrors } from './objects'
import { catalog, validate, schema, fail, smtpReady } from './flowSchema'
import { execute, logFlow, walk, authorize } from './flowEngine'
import { native } from '../src/relations'
export const flows = Router()
flows.use(requireAuth, requirePermission('records.read'))
const summary = {
  id: true,
  event: true,
  recordId: true,
  version: true,
  state: true,
  startedAt: true,
  queuedAt: true,
  endedAt: true,
  retries: true,
  reason: true,
  steps: true,
}
const active = {
  deletedAt: null,
  active: { not: null },
  type: { in: ['MANUAL', 'SCREEN'] as ('MANUAL' | 'SCREEN')[] },
}
flows.get('/items', async (_, res) =>
  res.json(
    await db.flowItem.findMany({
      where: { userId: res.locals.actor.id },
      orderBy: [{ done: 'asc' }, { createdAt: 'desc' }],
      take: 100,
      include: { execution: { select: { recordId: true, flowId: true } } },
    }),
  ),
)
flows.patch('/items/:id', async (req, res) =>
  res.json(
    await db.flowItem.update({
      where: { id: id.parse(req.params.id), userId: res.locals.actor.id },
      data: { done: z.boolean().parse(req.body.done) },
    }),
  ),
)
flows.use((_, res, next) =>
  res.locals.actor.role.name === 'VIEWER'
    ? res.status(403).json({ error: 'Access denied.' })
    : next(),
)
flows.get('/available', async (_, res) => {
  const list = await db.flow.findMany({ where: active })
  res.json(
    list
      .filter(
        (f) =>
          res.locals.actor.role.name === 'ADMIN' ||
          schema.parse(f.draft).editors,
      )
      .map(({ id, name, type, target, active }) => ({
        id,
        name,
        type,
        target,
        active,
      })),
  )
})
const submit = z.strictObject({
  token: z.uuid(),
  version: z.number().int(),
  recordId: id,
  answers: z.record(
    z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,35}$/),
    z.union([z.string().max(1500), z.boolean(), z.number()]),
  ),
})
for (const op of ['step', 'run'])
  flows.post('/:id/' + op, async (req, res) => {
    const actor: Actor = res.locals.actor,
      flowId = id.parse(req.params.id),
      { token, version, recordId, answers } = submit.parse(req.body)
    const eventKey = actor.id + ':' + token
    const result = await db.$transaction(async (tx) => {
      const f = await tx.flow.findFirstOrThrow({
        where: { ...active, id: flowId },
      })
      if (f.active !== version)
        throw new RecordError('Flow changed. Reload.', 409)
      const p = schema.parse(f.draft)
      authorize(actor, p)
      const unique = { flowId_eventKey: { flowId, eventKey } }
      const prev = await tx.flowExecution.findUnique({
        where: unique,
        select: { id: true },
      })
      if (prev) return prev
      const prompt = await walk(tx, p, actor, recordId, { answers }, [])
      if (op === 'step') return { prompt }
      if (prompt) fail('Complete all screens.')
      await tx.flowExecution.createMany({
        skipDuplicates: true,
        data: [
          {
            flowId,
            eventKey,
            version,
            actorId: actor.id,
            event: p.type,
            recordId,
            payload: { answers },
            steps: [],
          },
        ],
      })
      return tx.flowExecution.findUniqueOrThrow({
        where: unique,
        select: { id: true },
      })
    })
    if ('prompt' in result) return res.json(result)
    await execute(result.id)
    res.json(
      await db.flowExecution.findUniqueOrThrow({
        where: { id: result.id },
        select: summary,
      }),
    )
  })
flows.use(requireRole('ADMIN'), requirePermission('configuration.manage'))
flows.get('/', async (_, res) => {
  const rows = await db.flow.findMany({
    where: { deletedAt: null },
    include: { creator: { select: { name: true } }, schedule: true },
    orderBy: { updatedAt: 'desc' },
  })
  const runs = await db.flowExecution.findMany({
    where: { flowId: { in: rows.map((f) => f.id) } },
    orderBy: { queuedAt: 'desc' },
    distinct: ['flowId'],
    select: { ...summary, flowId: true },
  })
  res.json({
    rows: rows.map((f) => ({
      ...f,
      last: runs.find((r) => r.flowId === f.id),
    })),
    sources: await catalog(db),
    smtp: smtpReady(),
  })
})
flows.get('/:id/history', async (req, res) =>
  res.json(
    await db.flowExecution.findMany({
      where: { flowId: id.parse(req.params.id) },
      select: summary,
      take: 100,
      orderBy: { queuedAt: 'desc' },
    }),
  ),
)
flows.post('/validate', async (req, res) => {
  validate(schema.parse(req.body), await catalog(db), true)
  res.json({ valid: true })
})
const revision = z.number().int().positive()
async function existing(tx: Tx, key: string, version: unknown) {
  const f = await tx.flow.findUniqueOrThrow({
    where: { id: id.parse(key), deletedAt: null },
  })
  if (f.version !== revision.parse(version))
    throw new RecordError('Changed by another session. Reload.', 409)
  return f
}
function transaction<T>(fn: (tx: Tx) => Promise<T>) {
  return db.$transaction(fn, { isolationLevel: 'Serializable' })
}
for (const op of ['create', 'edit', 'clone']) {
  flows[op === 'edit' ? 'put' : 'post'](
    op === 'create' ? '/' : op === 'edit' ? '/:id' : '/:id/clone',
    async (req, res) => {
      const actor: Actor = res.locals.actor
      const row = await transaction(async (tx) => {
        const f =
          op === 'create'
            ? null
            : await existing(
                tx,
                String((req.params as { id: string }).id),
                req.body.version,
              )
        if (op === 'edit' && f?.active) fail('Deactivate before editing.')
        const draft = validate(
          schema.parse(
            op === 'clone' && f
              ? { ...schema.parse(f.draft), name: req.body.name }
              : req.body.draft,
          ),
          await catalog(tx),
        )
        const { name, type, target } = draft,
          data = {
            name,
            type,
            target,
            draft,
            customId: native(target) ? null : target,
            modifierId: actor.id,
          }
        const saved =
          op === 'edit' && f
            ? await tx.flow.update({
                where: { id: f.id, version: f.version },
                data: { ...data, version: { increment: 1 } },
              })
            : await tx.flow.create({ data: { ...data, creatorId: actor.id } })
        await logFlow(
          tx,
          actor,
          res.locals.requestId,
          saved.id,
          op === 'edit' ? 'Updated' : op === 'clone' ? 'Cloned' : 'Created',
        )
        return saved
      })
      res.status(op === 'edit' ? 200 : 201).json(row)
    },
  )
}
for (const op of ['activate', 'deactivate', 'delete']) {
  flows[op === 'delete' ? 'delete' : 'post'](
    '/:id' + (op === 'delete' ? '' : '/' + op),
    async (req, res) => {
      const actor: Actor = res.locals.actor
      res.json(
        await transaction(async (tx) => {
          const f = await existing(
            tx,
            String((req.params as { id: string }).id),
            req.body.version,
          )
          if (!!f.active !== (op === 'deactivate'))
            fail('Invalid state transition. Deactivate before deletion.')
          const version = f.version + 1
          if (op === 'activate') {
            const p = validate(schema.parse(f.draft), await catalog(tx), true)
            await tx.flowVersion.create({
              data: {
                flowId: f.id,
                version,
                definition: p,
                authorId: actor.id,
              },
            })
            if (p.type === 'SCHEDULED')
              await tx.flowSchedule.create({
                data: {
                  flowId: f.id,
                  nextAt: new Date(p.startAt),
                  minutes: p.minutes,
                },
              })
          } else {
            await tx.flowSchedule.deleteMany({ where: { flowId: f.id } })
            await tx.flowExecution.updateMany({
              where: { flowId: f.id, state: 'QUEUED' },
              data: {
                state: 'CANCELLED',
                endedAt: new Date(),
                payload: Prisma.DbNull,
              },
            })
          }
          const row = await tx.flow.update({
            where: { id: f.id, version: f.version },
            data: {
              modifierId: actor.id,
              version,
              active: op === 'activate' ? version : null,
              deletedAt: op === 'delete' ? new Date() : null,
            },
          })
          await logFlow(
            tx,
            actor,
            res.locals.requestId,
            f.id,
            op === 'activate'
              ? 'Activated'
              : op === 'delete'
                ? 'Deleted'
                : 'Deactivated',
          )
          return row
        }),
      )
    },
  )
}
flows.post('/runs/:id/retry', async (req, res) => {
  res.json(
    await transaction(async (tx) => {
      const job = await tx.flowExecution.findUniqueOrThrow({
        where: { id: id.parse(req.params.id) },
        include: { release: { include: { flow: true } } },
      })
      if (
        job.state !== 'FAILED' ||
        job.retries >= 2 ||
        job.release.flow.active !== job.version ||
        schema
          .parse(job.release.definition)
          .nodes.some((n) => n.kind === 'Email')
      )
        fail('Retry unavailable.')
      await logFlow(
        tx,
        res.locals.actor,
        res.locals.requestId,
        job.flowId,
        'Retry queued',
      )
      return tx.flowExecution.update({
        where: { id: job.id, state: 'FAILED' },
        data: {
          state: 'QUEUED',
          retries: { increment: 1 },
          reason: null,
          steps: [],
          startedAt: null,
          endedAt: null,
        },
        select: summary,
      })
    }),
  )
})
flows.use(customErrors)
