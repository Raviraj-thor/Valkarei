import { enqueueRecord } from './flowQueue'
import { checkRequired } from './layouts'
import { beforeDelete } from './links'
import { Router, type ErrorRequestHandler } from 'express'
import { z } from 'zod'
import { fields, kinds, optionsFor, label, type Module } from '../src/crmFields'
import { db, requireAuth, requirePermission, requireRole } from './security'
import {
  table,
  log,
  owner,
  details,
  bodySchema,
  id,
  RecordError,
  save,
  convert,
  conversion,
  type Tx,
} from './records'
import { seedDemo } from './demo'
export const crm = Router()
const read = requirePermission('records.read')
const create = requirePermission('records.create')
const update = requirePermission('records.update')
function write<T>(operation: (tx: Tx) => Promise<T>) {
  return db.$transaction(operation, { isolationLevel: 'Serializable' })
}
crm.use(requireAuth, read)
crm.post(
  '/demo',
  requireRole('ADMIN'),
  create,
  requirePermission('configuration.manage'),
  async (req, res) => {
    const input = z
      .strictObject({ includeCustom: z.boolean().optional() })
      .parse(req.body ?? {})
    res.json(
      await seedDemo(
        res.locals.actor.id,
        res.locals.requestId,
        input.includeCustom === true,
      ),
    )
  },
)
crm.get('/owners', async (_, res) =>
  res.json(
    await db.user.findMany({
      select: { id: true, name: true, isActive: true },
      orderBy: { name: 'asc' },
    }),
  ),
)
crm.get('/dashboard', async (_, res) => {
  const [
    leads,
    accounts,
    contacts,
    opportunities,
    open,
    won,
    status,
    stage,
    weighted,
  ] = await db.$transaction(
    [
      db.lead.count(),
      db.account.count(),
      db.contact.count(),
      db.opportunity.count(),
      db.opportunity.aggregate({
        where: { stage: { notIn: ['Closed Won', 'Closed Lost'] } },
        _sum: { amount: true },
      }),
      db.opportunity.aggregate({
        where: { stage: 'Closed Won' },
        _sum: { amount: true },
      }),
      db.lead.groupBy({
        by: ['status'],
        orderBy: { status: 'asc' },
        _count: true,
      }),
      db.opportunity.groupBy({
        by: ['stage'],
        orderBy: { stage: 'asc' },
        _count: true,
      }),
      db.opportunity.aggregate({
        where: { stage: { notIn: ['Closed Won', 'Closed Lost'] } },
        _sum: { expectedRevenue: true },
      }),
    ],
    { isolationLevel: 'RepeatableRead' },
  )
  res.json({
    leads,
    accounts,
    contacts,
    opportunities,
    weighted: weighted._sum.expectedRevenue ?? 0,
    open: open._sum.amount ?? 0,
    won: won._sum.amount ?? 0,
    status: Object.fromEntries(status.map((x) => [x.status, x._count])),
    stage: Object.fromEntries(stage.map((x) => [x.stage, x._count])),
  })
})
const search = {
  leads: ['firstName', 'lastName', 'company', 'email', 'phone', 'mobile'],
  accounts: ['name', 'industry', 'phone', 'accountNumber'],
  contacts: ['firstName', 'lastName', 'email', 'phone', 'mobile'],
  opportunities: ['name'],
}
async function list(m: Module, query: unknown) {
  const filters: Record<string, z.ZodType> = { ownerId: id.optional() }
  for (const f of fields[m]) {
    const choices = optionsFor(m, f)
    if (choices) filters[f] = z.enum(choices).optional()
    if (f.endsWith('Id')) filters[f] = id.optional()
  }
  const { q, page, pageSize, sort, order, aggregate, ...where } = z
    .strictObject({
      ...filters,
      aggregate: z.enum(['amount', 'expectedRevenue']).optional(),
      q: z.string().trim().max(120).default(''),
      page: z.coerce.number().int().min(1).max(1000000).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(10),
      sort: z
        .enum([
          ...fields[m],
          'createdAt',
          'updatedAt',
          ...(m === 'opportunities' ? ['expectedRevenue'] : []),
        ])
        .default('updatedAt'),
      order: z.enum(['asc', 'desc']).default('desc'),
    })
    .parse(query)
  const match = {
    ...where,
    AND: q
      ? q.split(/\s+/).map((word) => {
          const condition = {
            contains: word.replace(/[\\%_]/g, '\\$&'),
            mode: 'insensitive',
          }
          const OR: object[] = search[m].map((key) => ({ [key]: condition }))
          if (m === 'contacts' || m === 'opportunities')
            OR.push({ account: { name: condition } })
          if (m === 'opportunities')
            OR.push({
              primaryContact: {
                OR: [{ firstName: condition }, { lastName: condition }],
              },
            })
          return { OR }
        })
      : [],
  }
  return db.$transaction(
    async (tx) => {
      if (aggregate && m !== 'opportunities')
        throw new RecordError('Totals require opportunities.')
      const sum = aggregate
        ? ((
            await tx.opportunity.aggregate({
              where: match,
              _sum: { amount: true, expectedRevenue: true },
            })
          )._sum[aggregate] ?? 0)
        : undefined
      const model = table(tx, m)
      const total = await model.count({ where: match })
      const items = await model.findMany({
        where: match,
        include: {
          owner,
          ...(m === 'contacts' || m === 'opportunities'
            ? { account: { select: { id: true, name: true } } }
            : {}),
        },
        orderBy: [{ [sort]: order }, { id: 'asc' }],
        take: pageSize,
        skip: (page - 1) * pageSize,
      })
      return { items, total, page, pageSize, sum }
    },
    { isolationLevel: 'RepeatableRead' },
  )
}
crm.post('/leads/:id/convert', create, update, async (req, res) => {
  const key = id.parse(req.params.id),
    input = conversion.parse(req.body)
  res.json(
    await write(async (tx) => {
      const ctx = { actor: res.locals.actor, requestId: res.locals.requestId }
      const prior = await tx.lead.findUniqueOrThrow({ where: { id: key } })
      const contact = input.contactId
        ? await tx.contact.findUniqueOrThrow({ where: { id: input.contactId } })
        : undefined
      const row = await convert(tx, ctx, key, input)
      await enqueueRecord(tx, ctx, 'leads', row.id, row, prior)
      for (const [m, id, old] of [
        [
          'accounts',
          input.accountId ? null : row.convertedAccountId,
          undefined,
        ],
        [
          'contacts',
          contact?.accountId ? null : row.convertedContactId,
          contact,
        ],
        ['opportunities', row.convertedOpportunityId, undefined],
      ] as const)
        if (id)
          await enqueueRecord(
            tx,
            ctx,
            m,
            id,
            await table(tx, m).findUniqueOrThrow({ where: { id } }),
            old,
          )
      return row
    }),
  )
})
for (const m of kinds) {
  const path = '/' + m
  crm.get(path, async (req, res) => res.json(await list(m, req.query)))
  crm.get(path + '/:id', async (req, res) =>
    res.json(
      await table(db, m).findUniqueOrThrow({
        where: { id: id.parse(req.params.id) },
        include: { owner, ...details[m] },
      }),
    ),
  )
  for (const method of ['post', 'put'] as const) {
    const editing = method === 'put'
    crm[method](
      path + (editing ? '/:id' : ''),
      editing ? update : create,
      async (req, res) => {
        const data = bodySchema(m, editing).parse(req.body)
        const key = editing ? id.parse(req.params.id) : undefined
        res.status(editing ? 200 : 201).json(
          await write(async (tx) => {
            const prior = key
              ? await table(tx, m).findUniqueOrThrow({ where: { id: key } })
              : undefined
            const row = await save(
              tx,
              { actor: res.locals.actor, requestId: res.locals.requestId },
              m,
              data,
              key,
            )
            await checkRequired(tx, m, row)
            await enqueueRecord(
              tx,
              { actor: res.locals.actor, requestId: res.locals.requestId },
              m,
              row.id,
              row,
              prior,
            )
            return row
          }),
        )
      },
    )
  }
  crm.delete(
    path + '/:id',
    requirePermission('records.delete'),
    async (req, res) => {
      const key = id.parse(req.params.id)
      await write(async (tx) => {
        await beforeDelete(
          tx,
          { actor: res.locals.actor, requestId: res.locals.requestId },
          m,
          key,
        )
        const row = await table(tx, m).delete({ where: { id: key } })
        await log(
          tx,
          { actor: res.locals.actor, requestId: res.locals.requestId },
          m,
          row,
          'DELETE',
          'Deleted record',
        )
      })
      res.sendStatus(204)
    },
  )
}
const errors: ErrorRequestHandler = (e, _req, res, next) => {
  if (e instanceof RecordError)
    return res.status(e.status).json({ error: e.message })
  if (e instanceof z.ZodError) {
    const issue = e.issues[0]
    return res.status(400).json({
      error: label(issue.path.join(' ') || 'input') + ' — ' + issue.message,
    })
  }
  const messages: Record<string, string> = {
    P2002: 'This unique value is already in use.',
    P2003: 'Record is linked to other records. Resolve those links first.',
    P2034: 'Another change occurred. Refresh and retry.',
    P2025: 'Record not found.',
  }
  if (messages[e.code])
    return res
      .status(e.code === 'P2025' ? 404 : 409)
      .json({ error: messages[e.code] })
  next(e)
}
crm.use(errors)
