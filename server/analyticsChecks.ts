import { beforeAll, describe, it, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { db } from './security'
import type { call as http } from './auth.test'
import {
  newPlan,
  newBoard,
  type Plan,
  type Rule,
  type Board,
} from '../src/analyticsModel'
import { range } from './reportQuery'
export function analyticsChecks(call: typeof http) {
  describe('Analytics', () => {
    const tag = randomUUID().slice(0, 12),
      name = 'Analytics ' + tag
    let admin: string, editor: string, viewer: string, account: string
    const root = '/analytics',
      reports = root + '/reports',
      boards = root + '/boards'
    const rule = (
      field: string,
      value: string,
      op: Rule['op'] = 'Equals',
      group = 1,
    ): Rule => ({ field, value, op, group })
    const deals: Plan = {
      ...newPlan(),
      name,
      target: 'opportunities',
      columns: ['name', 'amount', 'stage'],
      rules: [rule('name', tag, 'Contains')],
      metric: 'Sum',
      measure: 'amount',
      sort: 'amount',
      group: 'stage',
      chart: 'Bar',
    }
    const preview = async (p: Plan, page = 1, size = 25) =>
      (
        await call(root + '/preview', 200, admin, {
          definition: p,
          paging: { page, size },
        })
      ).data
    const save = async (p: Plan, cookie = admin) =>
      (await call(reports, 201, cookie, { definition: p })).data
    const dash = (reportId: string): Board => ({
      ...newBoard(),
      name,
      active: true,
      audience: 'All',
      widgets: [
        {
          title: name,
          reportId,
          type: 'Pipeline Summary',
          width: 2,
          filters: [],
        },
      ],
    })
    beforeAll(async () => {
      admin = (
        await call('/auth/login', 200, '', {
          role: 'Admin',
          email: process.env.ADMIN_EMAIL,
          password: process.env.ADMIN_INITIAL_PASSWORD,
        })
      ).cookie
      for (const role of ['Editor', 'Viewer']) {
        const c = (
          await call('/auth/login', 200, '', {
            role,
            name: 'Analyst',
            email: randomUUID() + '@example.org',
          })
        ).cookie
        if (role === 'Editor') editor = c
        else viewer = c
      }
      account = (
        await call('/accounts', 201, admin, { name, industry: 'Technology' })
      ).data.id
      await call('/contacts', 201, admin, {
        lastName: name,
        accountId: account,
      })
      await call('/leads', 201, admin, { lastName: name, company: '=SUM(1,2)' })
      for (const [i, amount] of [10, 25, 30].entries())
        await call('/opportunities', 201, admin, {
          name: name + i,
          amount,
          accountId: account,
          stage: i === 2 ? 'Closed Won' : 'Prospecting',
          type: i ? 'New Business' : 'Existing Business',
        })
    })
    it('runs tabular sorting and pagination with a full grand total', async () => {
      const r = await preview(deals, 2, 1)
      expect(r.count).toBe(3)
      expect(r.total).toBe(65)
      expect(r.rows).toEqual([[name + '1', '25', 'Prospecting']])
    })
    it('generates chart groups, summaries and matrix totals', async () => {
      const r = await preview({ ...deals, format: 'Summary' })
      expect(r.points).toContainEqual({
        label: 'Prospecting',
        series: '',
        value: 35,
      })
      expect(r.rows).toContainEqual(['Closed Won', 30])
      const matrix = await preview({
        ...deals,
        format: 'Matrix',
        secondary: 'type',
      })
      expect(matrix.rows).toContainEqual(['Prospecting', 25, 10, 35])
      for (const [metric, n] of [
        ['Minimum', 10],
        ['Maximum', 30],
        ['Average', 65 / 3],
        ['Count', 3],
      ] as const)
        expect((await preview({ ...deals, metric })).total).toBeCloseTo(n)
    })
    it('filters using typed groups, numeric and text operators', async () => {
      const r = await preview({
        ...deals,
        rules: [
          ...deals.rules,
          rule('amount', '20', 'Greater Than'),
          rule('stage', 'Closed Won', 'Not In'),
          rule('name', 'missing-' + tag, 'Equals', 2),
        ],
      })
      expect(r.count).toBe(1)
      expect(r.total).toBe(25)
      expect(
        (
          await preview({
            ...deals,
            rules: [...deals.rules, rule('createdAt', '', 'Today')],
          })
        ).count,
      ).toBe(3)
    })
    it('uses UTC week, quarter, year and inclusive custom range boundaries', () => {
      const now = new Date('2026-01-01T12:00:00Z')
      expect(range(rule('createdAt', '', 'This Week'), now)).toEqual([
        '2025-12-29',
        '2026-01-05',
      ])
      expect(range(rule('createdAt', '', 'Last Quarter'), now)).toEqual([
        '2025-10-01',
        '2026-01-01',
      ])
      expect(range(rule('createdAt', '', 'Last Year'), now)).toEqual([
        '2025-01-01',
        '2026-01-01',
      ])
      expect(
        range(rule('createdAt', '2026-01-01,2026-01-04', 'Custom Range'), now),
      ).toEqual(['2026-01-01', '2026-01-05'])
    })
    it('reads accounts and joins contact parent fields', async () => {
      const p = {
        ...newPlan(),
        name,
        target: 'accounts',
        columns: ['name'],
        rules: [rule('name', name)],
      }
      expect((await preview(p)).rows).toEqual([[name]])
      expect(
        (
          await preview({
            ...p,
            format: 'Joined',
            target: 'contacts',
            columns: ['lastName', 'accountId.name'],
            rules: [rule('accountId.name', name)],
          })
        ).rows,
      ).toEqual([[name, name]])
    })
    it('limits custom reporting to opted-in objects and visible fields', async () => {
      const obj = (
        await call('/objects', 201, admin, {
          key: 'r' + tag.replaceAll('-', ''),
          label: 'Unit',
          plural: 'Units ' + tag,
          reports: true,
        })
      ).data
      await call('/objects/' + obj.id + '/fields', 201, admin, {
        key: 'score',
        kind: 'Number',
        label: 'Score',
      })
      await call('/custom/' + obj.id + '/records', 201, admin, {
        values: { name, score: 45 },
      })
      const p = {
        ...deals,
        target: obj.id,
        columns: ['name', 'score'],
        group: 'name',
        measure: 'score',
        sort: 'score',
      }
      expect((await preview(p)).total).toBe(45)
      await call('/objects/' + obj.id + '/fields', 201, admin, {
        key: 'internal',
        kind: 'Text',
        label: 'Internal',
        visible: false,
      })
      await call(reports, 400, admin, {
        definition: { ...p, columns: ['internal'] },
      })
      const saved = await save(p)
      await call(
        '/objects/' + obj.id,
        200,
        admin,
        { reports: false },
        undefined,
        'PATCH',
      )
      await call(reports + '/' + saved.id + '/run', 400, admin, {})
    })
    it('rejects invalid fields, incompatible operators, metrics and joins', async () => {
      for (const v of [
        { columns: ['invalid'] },
        { measure: 'name' },
        { rules: [rule('amount', 'x', 'Contains')] },
        { group: 'private.name' },
        { secondary: 'stage' },
        { format: 'Joined' },
      ])
        await call(reports, 400, admin, { definition: { ...deals, ...v } })
    })
    it('enforces viewer and editor permissions on reports, exports and dashboards', async () => {
      const r = await save(deals, editor)
      await call(reports, 403, viewer, { definition: deals })
      await call(reports, 403, editor, {
        definition: { ...deals, audience: 'All' },
      })
      await call(reports + '/' + r.id + '/csv', 403, viewer, {})
      await call(reports + '/' + r.id + '/run', 403, viewer, {})
      await call(boards, 403, editor, { board: dash(r.id) })
      await call(boards, 400, admin, { board: dash(r.id) })
      await call(
        reports + '/' + r.id,
        403,
        editor,
        { version: 1 },
        undefined,
        'DELETE',
      )
    })
    it('executes a persisted report, tracks recency and audits changes', async () => {
      const r = await save({ ...deals, audience: 'All' })
      const path = reports + '/' + r.id
      expect((await call(path + '/run', 200, viewer, {})).data.total).toBe(65)
      expect(await db.reportView.count({ where: { reportId: r.id } })).toBe(1)
      const next = (
        await call(reports, 200, admin, {
          id: r.id,
          version: 1,
          definition: { ...deals, name: 'Edited' },
        })
      ).data
      expect(next.version).toBe(2)
      await call(path + '/run', 403, viewer, {})
      await call(path, 204, admin, { version: 2 }, undefined, 'DELETE')
      expect(
        (await db.auditLog.findMany({ where: { recordId: r.id } }))
          .map((a) => a.changeSummary)
          .sort(),
      ).toEqual([
        'Report Created',
        'Report Deleted',
        'Report Executed',
        'Report Updated',
      ])
    })
    it('exports filtered leads as escaped CSV with formula neutralization', async () => {
      const r = await save({
        ...newPlan(),
        name,
        columns: ['company'],
        rules: [rule('lastName', name)],
        audience: 'All',
      })
      const res = await fetchForExport(r.id, viewer)
      expect(res).toBe('"Company"\r\n"\'=SUM(1,2)"')
    })
    async function fetchForExport(key: string, cookie: string) {
      return (
        await call(
          reports + '/' + key + '/csv',
          200,
          cookie,
          {},
          undefined,
          'POST',
          true,
        )
      ).data
    }
    it('saves assigned dashboard, filters pipeline, protects references and audits assignment', async () => {
      const r = await save({ ...deals, audience: 'All' }),
        b = dash(r.id)
      b.widgets.push({
        type: 'Record Count',
        title: 'Matches',
        reportId: r.id,
        width: 1,
        filters: [rule('amount', '20', 'Greater Than')],
      })
      const d = (await call(boards, 201, admin, { board: b })).data
      const values = (
        await call(root + '/dashboard', 200, viewer, { id: d.id })
      ).data
      expect(values[0].total).toBe(35)
      expect(values[1].count).toBe(2)
      await call(
        reports + '/' + r.id,
        409,
        admin,
        { version: 1 },
        undefined,
        'DELETE',
      )
      await call(boards, 200, admin, {
        id: d.id,
        version: 1,
        board: { ...b, active: false },
      })
      await call(root + '/dashboard', 403, viewer, { id: d.id })
      await call(
        boards + '/' + d.id,
        204,
        admin,
        { version: 2 },
        undefined,
        'DELETE',
      )
      expect(
        await db.auditLog.count({
          where: {
            recordId: d.id,
            changeSummary: 'Dashboard Assignment Changed',
          },
        }),
      ).toBe(2)
    })
  })
}
