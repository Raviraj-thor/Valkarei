import { Prisma } from '@prisma/client'
import nodemailer from 'nodemailer'
import { db, audit, selection, profile, type Actor } from './security'
import { RecordError, bodySchema, table, save, type Tx } from './records'
import { checkRequired } from './layouts'
import { locked } from './objects'
import { saveCustom } from './custom'
import { native } from '../src/relations'
import { type Graph, type Prompt, actions } from '../src/flowModel'
import { record, variables, matches, resolve, type Bag } from './flowQueue'
import { schema, catalog, validate, cast, fieldOf, fail } from './flowSchema'
export function authorize(actor: Actor, p: Graph) {
  const u = profile(actor)
  if (
    !u.isActive ||
    !u.permissions.includes('records.read') ||
    u.role === 'VIEWER' ||
    (u.role === 'EDITOR' &&
      ((['SCREEN', 'MANUAL'].includes(p.type) && !p.editors) ||
        p.type === 'SCHEDULED')) ||
    (u.role === 'ADMIN' && !u.permissions.includes('configuration.manage'))
  )
    throw new RecordError('Execution denied.', 403)
}
export type Payload = {
  invalidEntry?: boolean
  answers?: Bag
  snapshot?: Bag
  changed?: string[]
}
export async function walk(
  tx: Tx,
  p: Graph,
  actor: Actor,
  key: string,
  payload: Payload,
  steps: string[],
  executionId?: string,
  now = new Date(),
): Promise<Prompt | null> {
  authorize(actor, p)
  if (payload.invalidEntry) fail('Invalid entry condition.')
  const c = await catalog(tx)
  validate(p, c, true)
  const current = await record(tx, p.target, key)
  const vars = variables(payload.snapshot ?? current, key, actor.id, now),
    permissions = profile(actor).permissions
  let n = p.nodes.find((x) => x.kind === 'Start')
  const seen = new Set<string>()
  while (n) {
    if (seen.has(n.id) || seen.size >= 50) fail('Execution limit reached.')
    seen.add(n.id)
    steps.push(n.kind + ' ' + n.id)
    const value = resolve(vars, n.value),
      variable = '$var.' + n.key
    let next: string = n.next
    if (!executionId && actions.includes(n.kind)) return null
    switch (n.kind) {
      case 'Start':
        if (p.type !== 'RECORD' && !matches(p, c, n, vars, [])) {
          if (p.type === 'SCHEDULED') {
            steps.push('Entry conditions not met')
            return null
          }
          fail('Entry conditions not met.')
        }
        break
      case 'End':
        return null
      case 'Failure':
        throw new RecordError('Failure branch reached.')
      case 'Decision':
        if (!matches(p, c, n, vars, payload.changed ?? [])) next = n.otherwise
        break
      case 'Assignment':
        vars[variable] = cast(value, n.input)
        break
      case 'Screen': {
        if (!Object.hasOwn(payload.answers ?? {}, n.key))
          return {
            key: n.key,
            title: n.title,
            kind: n.input,
            choices: n.choices,
            required: n.required,
          }
        const input = payload.answers![n.key]
        if (
          (n.input === 'Checkbox' && typeof input !== 'boolean') ||
          (n.input === 'Date' && input && String(input).length !== 10)
        )
          fail('Invalid screen value.')
        const v = cast(
          typeof input === 'string' ? input.trim() : input,
          n.input,
        )
        if (
          (n.required && (v === null || v === false)) ||
          (v !== null &&
            n.input === 'Dropdown' &&
            !n.choices.includes(String(v)))
        )
          fail('Check required input and options.')
        vars[variable] = v
        break
      }
      case 'Get Record':
        vars[variable] = (await record(tx, n.source, String(value)))[n.field]
        break
      case 'Notification':
      case 'Create Task':
        if (!String(value ?? '').trim()) fail('Message required.')
        await tx.flowItem.create({
          data: {
            executionId: executionId!,
            kind: n.kind === 'Notification' ? 'NOTIFICATION' : 'TASK',
            message: String(value).slice(0, 3000),
            userId: actor.id,
          },
        })
        break
      case 'Email': {
        const env = process.env
        const transport = nodemailer.createTransport({
          host: env.FLOW_SMTP_HOST,
          port: 465,
          secure: true,
          auth: { user: env.FLOW_SMTP_USER, pass: env.FLOW_SMTP_PASSWORD },
          connectionTimeout: 2500,
          greetingTimeout: 2000,
          socketTimeout: 3000,
          disableFileAccess: true,
          disableUrlAccess: true,
        })
        const info = await transport.sendMail({
          from: env.FLOW_EMAIL_FROM,
          to: env.FLOW_EMAIL_TO,
          subject: 'Valkarei CRM',
          text: String(value ?? ''),
        })
        if (!info.accepted.length) fail('Delivery not accepted.')
        break
      }
      case 'Assign Owner':
      case 'Update Record':
      case 'Create Record': {
        const create = n.kind === 'Create Record',
          target = create ? n.source : p.target
        if (!permissions.includes(create ? 'records.create' : 'records.update'))
          fail('Write access denied.')
        const values =
          n.kind === 'Assign Owner'
            ? { ownerId: value }
            : Object.fromEntries(
                n.values.map((v) => [
                  v.field,
                  cast(
                    resolve(vars, v.value),
                    fieldOf(c, target, v.field).kind,
                  ),
                ]),
              )
        const ctx = { actor, requestId: executionId! }
        if (native(target)) {
          const saved = await save(
            tx,
            ctx,
            target,
            bodySchema(target, !create).parse(values),
            create ? undefined : key,
          )
          await checkRequired(tx, target, saved)
        } else {
          const obj = await locked(tx, target)
          await saveCustom(
            tx,
            ctx,
            obj,
            create
              ? null
              : await tx.crmRecord.findFirstOrThrow({
                  where: { objectId: target, id: key },
                }),
            { values },
          )
        }
        break
      }
    }
    n = p.nodes.find((x) => x.id === next)
  }
  return fail('Missing endpoint.')
}
export function logFlow(
  tx: Tx,
  actor: Actor,
  requestId: string,
  recordId: string,
  changeSummary: string,
) {
  return audit(tx, requestId, actor, {
    recordId,
    module: 'Flows',
    action: 'CONFIGURATION_CHANGE',
    changeSummary: 'Flow ' + changeSummary,
  })
}
export async function execute(id: string) {
  const startedAt = new Date()
  const claim = await db.flowExecution.updateMany({
    where: { id, state: 'QUEUED' },
    data: { state: 'RUNNING', startedAt },
  })
  if (!claim.count) return
  const steps: string[] = []
  try {
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "FlowExecution" WHERE id=${id} FOR UPDATE`
        const job = await tx.flowExecution.findUniqueOrThrow({
          where: { id },
          include: {
            actor: { select: selection },
            release: { include: { flow: true } },
          },
        })
        if (
          job.state !== 'RUNNING' ||
          job.startedAt?.getTime() !== startedAt.getTime()
        )
          return
        if (job.release.flow.active !== job.version) {
          await tx.flowExecution.update({
            where: { id },
            data: {
              state: 'CANCELLED',
              endedAt: new Date(),
              payload: Prisma.DbNull,
            },
          })
          return
        }
        const prompt = await walk(
          tx,
          schema.parse(job.release.definition),
          job.actor,
          job.recordId,
          (job.payload ?? {}) as Payload,
          steps,
          id,
          job.queuedAt,
        )
        if (prompt) fail('Screen input missing.')
        await tx.flowExecution.update({
          where: { id },
          data: {
            state:
              steps.at(-1) === 'Entry conditions not met'
                ? 'CANCELLED'
                : 'COMPLETED',
            endedAt: new Date(),
            steps,
            payload: Prisma.DbNull,
          },
        })
        await logFlow(
          tx,
          job.actor,
          id,
          job.flowId,
          steps.at(-1) === 'Entry conditions not met' ? 'Skipped' : 'Executed',
        )
      },
      { timeout: 10000, isolationLevel: 'Serializable' },
    )
  } catch {
    await markFailed(
      id,
      startedAt,
      steps,
      'Execution failed at ' +
        (steps.at(-1)?.split(' ').slice(0, -1).join(' ') || 'validation') +
        '. Check permissions, configuration and record values.',
    )
  }
}
async function markFailed(
  id: string,
  startedAt: Date,
  steps: string[],
  reason: string,
) {
  await db.$transaction(async (tx) => {
    const saved = await tx.flowExecution.updateMany({
      where: { id, state: 'RUNNING', startedAt },
      data: { state: 'FAILED', reason, endedAt: new Date(), steps },
    })
    if (saved.count) {
      const j = await tx.flowExecution.findUniqueOrThrow({
        where: { id },
        include: { actor: { select: selection } },
      })
      await logFlow(tx, j.actor, id, j.flowId, 'Failed')
    }
  })
}
export async function scheduleDue(now = new Date()) {
  await db.$transaction(async (tx) => {
    const [due] = await tx.$queryRaw<
      { flowId: string }[]
    >`SELECT "flowId" FROM "FlowSchedule" WHERE "nextAt"<=${now} ORDER BY "nextAt" LIMIT 1 FOR UPDATE SKIP LOCKED`
    if (!due) return
    const s = await tx.flowSchedule.findUniqueOrThrow({
      where: due,
      include: {
        flow: {
          include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
        },
      },
    })
    const { target, active, id } = s.flow
    if (!active || !s.nextAt) return
    const args = {
      where: { id: { gt: s.cursor ?? undefined } },
      select: { id: true },
      orderBy: { id: 'asc' as const },
      take: 20,
    }
    const rows = native(target)
      ? await table(tx, target).findMany(args)
      : await tx.crmRecord.findMany({
          ...args,
          where: { ...args.where, objectId: target },
        })
    const time = s.nextAt.getTime(),
      ms = s.minutes * 60000
    await tx.flowExecution.createMany({
      skipDuplicates: true,
      data: rows.map((row) => ({
        flowId: id,
        version: active,
        recordId: row.id,
        event: 'SCHEDULED',
        eventKey: 'schedule:' + time + ':' + row.id,
        actorId: s.flow.versions[0].authorId,
        steps: [],
      })),
    })
    await tx.flowSchedule.update({
      where: due,
      data:
        rows.length === 20
          ? { cursor: rows.at(-1)!.id }
          : {
              cursor: null,
              nextAt: ms
                ? new Date(time + (1 + Math.floor((+now - time) / ms)) * ms)
                : null,
            },
    })
  })
}
export async function drain() {
  for (const stale of await db.flowExecution.findMany({
    where: {
      state: 'RUNNING',
      startedAt: { lt: new Date(Date.now() - 60000) },
    },
    take: 10,
  }))
    await markFailed(
      stale.id,
      stale.startedAt!,
      [],
      'Worker interrupted. Check any external delivery before proceeding.',
    )
  for (const { id } of await db.flowExecution.findMany({
    where: { state: 'QUEUED', readyAt: { lte: new Date() } },
    orderBy: { queuedAt: 'asc' },
    select: { id: true },
    take: 20,
  }))
    await execute(id)
}
export function startWorker(interval = 2000) {
  let busy = false
  return setInterval(async () => {
    if (busy) return
    busy = true
    try {
      await scheduleDue()
      await drain()
    } catch {
      console.error('Automation worker unavailable. Retrying next tick.')
    } finally {
      busy = false
    }
  }, interval).unref()
}
