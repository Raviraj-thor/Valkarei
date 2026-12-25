import { placement, type FieldInfo } from '../src/layoutTypes'
import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { call as http } from './auth.test'
import { db } from './security'
import {
  step,
  emptyGraph,
  type Graph,
  type Step,
  type FlowRow,
} from '../src/flowModel'
import { execute, scheduleDue } from './flowEngine'
import { evaluate } from './flowSchema'
export function flowChecks(call: typeof http) {
  describe('Flow engine', () => {
    let admin: string, editor: string, viewer: string, lead: string
    const created: string[] = []
    beforeAll(async () => {
      admin = (
        await call('/auth/login', 200, '', {
          role: 'Admin',
          email: process.env.ADMIN_EMAIL,
          password: process.env.ADMIN_INITIAL_PASSWORD,
        })
      ).cookie
      for (const role of ['Editor', 'Viewer']) {
        const { cookie } = await call('/auth/login', 200, '', {
          role,
          name: 'Flow tester',
          email: randomUUID() + '@example.org',
        })
        if (role === 'Editor') editor = cookie
        else viewer = cookie
      }
      lead = (
        await call('/leads', 201, admin, {
          lastName: 'Flow',
          company: 'Original',
        })
      ).data.id
    })
    afterEach(async () => {
      for (const id of created.splice(0)) {
        const f = await db.flow.findUniqueOrThrow({ where: { id } })
        if (f.active)
          await call('/flows/' + id + '/deactivate', 200, admin, {
            version: f.version,
          })
      }
    })
    function graph(...nodes: Step[]) {
      const g = emptyGraph()
      g.name = 'Test ' + randomUUID()
      g.nodes.splice(1, 0, ...nodes)
      g.nodes.forEach((n, i) => (n.next = g.nodes[i + 1]?.id ?? ''))
      return g
    }
    const task = () => ({ ...step('Create Task'), value: 'Review' })
    const update = () => ({
      ...step('Update Record'),
      values: [{ field: 'company', value: 'Automated' }],
    })
    async function activate(draft: Graph): Promise<FlowRow> {
      const { data } = await call('/flows', 201, admin, { draft })
      created.push(data.id)
      return (
        await call('/flows/' + data.id + '/activate', 200, admin, {
          version: data.version,
        })
      ).data
    }
    const input = () => ({
      recordId: lead,
      version: 2,
      token: randomUUID(),
      answers: {},
    })
    it('denies metadata and history to non-admin roles', async () => {
      for (const cookie of [editor, viewer]) {
        await call('/flows', 403, cookie)
        await call('/flows', 403, cookie, { draft: graph() })
        await call('/flows/' + lead + '/history', 403, cookie)
      }
    })
    it('rejects invalid edges, cycles, references, unknown nodes and missing SMTP', async () => {
      const g = graph(task())
      for (const n of [
        { next: randomUUID() },
        { next: g.nodes[0].id },
        { kind: 'Script' },
        { value: '$record.passwordHash' },
      ])
        await call('/flows/validate', 400, admin, {
          ...g,
          nodes: [g.nodes[0], { ...g.nodes[1], ...n }, g.nodes[2]],
        })
      const mail = graph({ ...step('Email'), value: 'Delivery' })
      mail.type = 'MANUAL'
      const host = process.env.FLOW_SMTP_HOST
      try {
        delete process.env.FLOW_SMTP_HOST
        expect(
          (await call('/flows/validate', 400, admin, mail)).data.error,
        ).toContain('SMTP')
      } finally {
        if (host) process.env.FLOW_SMTP_HOST = host
      }
    })
    it('clones, renames, rejects stale edits and archives inactive versions', async () => {
      const f = await activate(graph(task()))
      await call(
        '/flows/' + f.id,
        400,
        admin,
        { version: f.version },
        undefined,
        'DELETE',
      )
      const path =
        '/flows/' +
        (
          await call('/flows/' + f.id + '/clone', 201, admin, {
            version: f.version,
            name: 'Copy',
          })
        ).data.id
      const body = { draft: { ...f.draft, name: 'Renamed' }, version: 1 }
      expect(
        (await call(path, 200, admin, body, undefined, 'PUT')).data.name,
      ).toBe('Renamed')
      await call(path, 409, admin, body, undefined, 'PUT')
      await call(path, 200, admin, { version: 2 }, undefined, 'DELETE')
    })
    for (const [target, body] of Object.entries({
      leads: { lastName: 'Test', company: 'Automation' },
      accounts: { name: 'Automation' },
      contacts: { lastName: 'Automation' },
      opportunities: { name: 'Automation' },
    })) {
      it('queues and executes once for ' + target, async () => {
        const f = await activate({ ...graph(task()), target })
        const { data } = await call('/' + target, 201, editor, body)
        const job = await db.flowExecution.findFirstOrThrow({
          where: { flowId: f.id, recordId: data.id },
        })
        await Promise.all([execute(job.id), execute(job.id)])
        expect(
          await db.flowItem.count({ where: { executionId: job.id } }),
        ).toBe(1)
        const run = (await call('/flows/' + f.id + '/history', 200, admin))
          .data[0]
        expect(run.state).toBe('COMPLETED')
        expect(run.steps).toHaveLength(3)
        expect(
          await db.auditLog.count({ where: { recordId: f.id } }),
        ).toBeGreaterThanOrEqual(3)
      })
    }
    it('uses a custom object and field in a real trigger', async () => {
      const key = 'auto_' + randomUUID().replaceAll('-', '')
      const obj = (
        await call('/objects', 201, admin, {
          key,
          label: 'Automation',
          plural: 'Automation ' + key.slice(-7),
          nameLabel: 'Sequence',
          nameType: 'Auto Number',
        })
      ).data
      const g = graph({ ...task(), value: '$record.' + obj.fields[0].key })
      const f = await activate({ ...g, target: obj.id })
      const { data } = await call(
        '/custom/' + obj.id + '/records',
        201,
        admin,
        { values: {} },
      )
      const job = await db.flowExecution.findFirstOrThrow({
        where: { flowId: f.id },
      })
      await execute(job.id)
      expect(
        (await db.flowItem.findFirstOrThrow({ where: { executionId: job.id } }))
          .message,
      ).toBe(data.values[obj.fields[0].key])
    })
    it('applies required layout fields to flow-created custom records', async () => {
      const key = 'layout_' + randomUUID().replaceAll('-', '')
      const obj = (
        await call('/objects', 201, admin, {
          key,
          label: 'Fixture',
          plural: 'Fixtures ' + key.slice(-7),
        })
      ).data
      await call('/objects/' + obj.id + '/fields', 201, admin, {
        key: 'serial',
        label: 'Serial',
        kind: 'Text',
      })
      const fields: FieldInfo[] = (
        await call('/layouts/fields/' + obj.id, 200, admin)
      ).data
      await call('/layouts', 201, admin, {
        objectKey: obj.id,
        name: 'Units',
        active: true,
        isDefault: true,
        sections: [
          {
            title: 'Details',
            columns: 1,
            fields: fields.map((f) => ({ ...placement(f), required: true })),
          },
        ],
      })
      const action = {
        ...step('Create Record'),
        source: obj.id,
        values: [{ field: 'name', value: 'Unit' }],
      }
      for (const ok of [false, true]) {
        if (ok) action.values.push({ field: 'serial', value: 'Code' })
        const f = await activate({ ...graph(action), type: 'MANUAL' })
        expect(
          (await call('/flows/' + f.id + '/run', 200, admin, input())).data
            .state,
        ).toBe(ok ? 'COMPLETED' : 'FAILED')
        expect(await db.crmRecord.count({ where: { objectId: obj.id } })).toBe(
          ok ? 1 : 0,
        )
      }
    })
    it('matches changed fields, branches and updates without re-entry', async () => {
      const decision = step('Decision'),
        g = graph(decision, update())
      g.event = 'UPDATE'
      g.nodes[0].rules = [
        { left: '$record.company', op: 'Changed', group: 1, right: '' },
      ]
      decision.rules = [
        {
          left: '$record.company',
          op: 'Starts With',
          group: 1,
          right: 'Match',
        },
      ]
      decision.otherwise = g.nodes.at(-1)!.id
      const f = await activate(g)
      for (const body of [{ phone: '123' }, { company: 'Match record' }])
        await call('/leads/' + lead, 200, admin, body, undefined, 'PUT')
      const where = { flowId: f.id }
      await execute((await db.flowExecution.findFirstOrThrow({ where })).id)
      expect(
        (await db.lead.findUniqueOrThrow({ where: { id: lead } })).company,
      ).toBe('Automated')
      expect(await db.flowExecution.count({ where })).toBe(1)
    })
    it('executes manual create with editor opt-in and idempotent token', async () => {
      const f = await activate({
        ...graph({
          ...step('Create Record'),
          source: 'accounts',
          values: [{ field: 'name', value: '$id' }],
        }),
        type: 'MANUAL',
        editors: true,
      })
      const path = '/flows/' + f.id + '/run',
        body = input()
      await call(path, 403, viewer, body)
      for (let i = 0; i < 2; i++)
        expect((await call(path, 200, editor, body)).data.state).toBe(
          'COMPLETED',
        )
      expect(await db.account.count({ where: { name: lead } })).toBe(1)
    })
    it('replays conditional screens before committing', async () => {
      const screen = { ...step('Screen'), key: 'answer' },
        d = step('Decision')
      const g = graph(
        screen,
        d,
        { ...step('Screen'), key: 'confirm', input: 'Checkbox' },
        { ...step('Notification'), value: '$var.answer' },
      )
      d.rules = [{ left: '$var.answer', op: 'Equals', right: 'Next', group: 1 }]
      d.otherwise = g.nodes.at(-1)!.id
      const f = await activate({ ...g, type: 'SCREEN' })
      const body = input(),
        path = '/flows/' + f.id
      await call(path + '/run', 403, editor, body)
      await call(path + '/run', 400, admin, body)
      expect(
        (
          await call(path + '/step', 200, admin, {
            ...body,
            answers: { answer: 'Next' },
          })
        ).data.prompt.key,
      ).toBe('confirm')
      expect(await db.flowExecution.count({ where: { flowId: f.id } })).toBe(0)
      expect(
        (
          await call(path + '/run', 200, admin, {
            ...body,
            answers: { answer: 'Next', confirm: true },
          })
        ).data.state,
      ).toBe('COMPLETED')
    })
    it('rolls back a failed branch and bounds retry with audited failure', async () => {
      const g = graph(task(), step('Failure'))
      g.nodes.pop()
      g.nodes.at(-1)!.next = ''
      const f = await activate({ ...g, type: 'MANUAL' })
      const { data } = await call(
        '/flows/' + f.id + '/run',
        200,
        admin,
        input(),
      )
      expect(data.state).toBe('FAILED')
      const retry = '/flows/runs/' + data.id + '/retry'
      for (let i = 0; i < 2; i++) {
        await call(retry, 200, admin, {})
        await execute(data.id)
      }
      await call(retry, 400, admin, {})
      expect(await db.flowItem.count({ where: { executionId: data.id } })).toBe(
        0,
      )
      expect(
        await db.auditLog.count({
          where: { recordId: f.id, changeSummary: 'Flow Failed' },
        }),
      ).toBe(3)
    })
    it('claims one scheduled batch across competing workers', async () => {
      const f = await activate({
        ...graph(task()),
        type: 'SCHEDULED',
        startAt: new Date(Date.now() - 1000).toISOString(),
      })
      await Promise.all([scheduleDue(), scheduleDue()])
      const rows = await db.flowExecution.findMany({ where: { flowId: f.id } })
      expect(rows.length).toBeGreaterThan(0)
      expect(new Set(rows.map((r) => r.recordId)).size).toBe(rows.length)
      await execute(rows[0].id)
      expect(
        await db.flowItem.count({ where: { executionId: rows[0].id } }),
      ).toBe(1)
    })
    it('compares numeric, list, empty and text values', () => {
      for (const [op, left, right] of [
        ['Greater Than', '12', '2'],
        ['In', 'Gold', 'Silver, Gold'],
        ['Is Empty', null, ''],
        ['Does Not Contain', 'Hello', 'abc'],
      ] as const)
        expect(
          evaluate(
            { op, left: '', right, group: 1 },
            left,
            right,
            op === 'Greater Than' ? 'Number' : 'Text',
            [],
          ),
        ).toBe(true)
    })
  })
}
