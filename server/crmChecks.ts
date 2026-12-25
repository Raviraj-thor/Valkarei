import { it, expect, beforeAll, describe } from 'vitest'
import { randomUUID } from 'node:crypto'
import { db } from './security'
import type { call as http } from './auth.test'
export function crmChecks(call: typeof http) {
  describe('PostgreSQL CRM', () => {
    const tag = randomUUID()
    const fixtures = {
      leads: { lastName: tag, company: 'Quay', status: 'Qualified' },
      accounts: { name: tag },
      contacts: { lastName: tag },
      opportunities: { name: tag, amount: 120.25, probability: 40 },
    }
    let admin: string, editor: string, viewer: string
    const put = (path: string, status: number, cookie: string, body: object) =>
      call(path, status, cookie, body, undefined, 'PUT')
    const remove = (path: string, status: number, cookie: string) =>
      call(path, status, cookie, undefined, undefined, 'DELETE')
    beforeAll(async () => {
      admin = (
        await call('/auth/login', 200, '', {
          role: 'Admin',
          email: process.env.ADMIN_EMAIL,
          password: process.env.ADMIN_INITIAL_PASSWORD,
        })
      ).cookie
      editor = (
        await call('/auth/login', 200, '', {
          role: 'Editor',
          name: 'Editor',
          email: tag + '@example.org',
        })
      ).cookie
      viewer = (
        await call('/auth/login', 200, '', {
          role: 'Viewer',
          name: 'Reader',
          email: 'v' + tag + '@example.org',
        })
      ).cookie
    })
    it.each(Object.entries(fixtures))(
      '%s CRUD, permissions and audit',
      async (m, body) => {
        const path = '/' + m
        await call(path, 401)
        await call(path, 403, viewer, body)
        await call(path, 400, editor, { ...body, role: 'ADMIN' })
        const { data } = await call(path, 201, editor, body)
        const url = path + '/' + data.id
        expect((await call(url, 200, viewer)).data.owner.name).toBe('Editor')
        await put(url, 403, viewer, { description: 'x' })
        await put(url, 403, editor, { ownerId: data.ownerId })
        await put(url, 200, editor, { description: 'Edited' })
        expect((await call(url, 200, admin)).data.description).toBe('Edited')
        await put(url, 200, admin, { description: 'Approved' })
        await remove(url, 403, editor)
        await remove(url, 403, viewer)
        await remove(url, 204, admin)
        await call(url, 404, viewer)
        expect(
          (
            await db.auditLog.findMany({
              where: { recordId: data.id },
              orderBy: { timestamp: 'asc' },
            })
          ).map((x) => x.action),
        ).toEqual(['CREATE', 'UPDATE', 'UPDATE', 'DELETE'])
      },
    )
    it('validates fields, associations, calculated amounts and related lists', async () => {
      await call('/opportunities', 400, editor, {
        name: 'Invalid',
        probability: 101,
      })
      await call('/leads', 400, editor, {
        ...fixtures.leads,
        status: 'Converted',
      })
      await call('/contacts', 400, editor, {
        lastName: 'Test',
        accountId: 'c' + tag.replaceAll('-', ''),
      })
      const account = (await call('/accounts', 201, admin, fixtures.accounts))
        .data
      const contact = (
        await call('/contacts', 201, editor, {
          ...fixtures.contacts,
          accountId: account.id,
        })
      ).data
      const deal = (
        await call('/opportunities', 201, editor, {
          ...fixtures.opportunities,
          accountId: account.id,
          primaryContactId: contact.id,
        })
      ).data
      expect(Number(deal.expectedRevenue)).toBe(48.1)
      expect(
        Number(
          (
            await put('/opportunities/' + deal.id, 200, editor, {
              probability: 80,
            })
          ).data.expectedRevenue,
        ),
      ).toBe(96.2)
      const detail = (await call('/accounts/' + account.id, 200, viewer)).data
      expect(detail.contacts[0].id).toBe(contact.id)
      expect(detail.opportunities[0].id).toBe(deal.id)
      await remove('/accounts/' + account.id, 409, admin)
    })
    it('filters, sorts and paginates matching leads', async () => {
      for (const firstName of ['Beta', 'Alpha'])
        await call('/leads', 201, editor, {
          ...fixtures.leads,
          firstName,
          rating: 'Hot',
        })
      const path =
        '/leads?q=' +
        tag +
        '&status=Qualified&rating=Hot&pageSize=1&sort=firstName&order=asc'
      expect((await call(path, 200, viewer)).data.items[0].firstName).toBe(
        'Alpha',
      )
      expect(
        (await call(path + '&page=2', 200, viewer)).data.items[0].firstName,
      ).toBe('Beta')
      await call('/leads?pageSize=0', 400, admin)
    })
    it('converts once, rolls back invalid links and reuses existing records', async () => {
      const lead = (await call('/leads', 201, editor, fixtures.leads)).data
      const path = '/leads/' + lead.id + '/convert'
      await call(path, 403, viewer, {})
      const { data } = await call(path, 200, editor, {
        opportunity: fixtures.opportunities,
      })
      expect(data.status).toBe('Converted')
      expect(
        (
          await db.opportunity.findUniqueOrThrow({
            where: { id: data.convertedOpportunityId },
          })
        ).primaryContactId,
      ).toBe(data.convertedContactId)
      await call(path, 409, editor, {})
      const other = (await call('/leads', 201, admin, fixtures.leads)).data
      const next = '/leads/' + other.id + '/convert'
      const count = await db.account.count()
      await call(next, 409, admin, { contactId: data.convertedContactId })
      expect(await db.account.count()).toBe(count)
      await call(next, 200, admin, {
        accountId: data.convertedAccountId,
        contactId: data.convertedContactId,
      })
      expect(
        await db.auditLog.count({
          where: { recordId: lead.id, action: 'LEAD_CONVERSION' },
        }),
      ).toBe(1)
    })
    it('loads one demo set and returns accurate dashboard values', async () => {
      await call('/demo', 403, editor, {})
      await call('/demo', 200, admin, {})
      expect((await call('/demo', 200, admin, {})).data).toEqual({
        accounts: 0,
        contacts: 0,
        leads: 0,
        opportunities: 0,
      })
      const where = { demoData: true, demoKey: { not: null } }
      expect(
        await Promise.all([
          db.lead.count({ where }),
          db.account.count({ where }),
          db.contact.count({ where }),
          db.opportunity.count({ where }),
        ]),
      ).toEqual([25, 10, 20, 12])
      const { data } = await call('/dashboard', 200, viewer)
      expect(data.leads).toBe(await db.lead.count())
      expect(data.status.Qualified).toBe(
        await db.lead.count({ where: { status: 'Qualified' } }),
      )
      const rows = await db.opportunity.findMany()
      expect(Number(data.open)).toBeCloseTo(
        rows
          .filter((x) => !x.stage.startsWith('Closed'))
          .reduce((s, r) => s + Number(r.amount), 0),
      )
      expect(Number(data.won)).toBeCloseTo(
        rows
          .filter((x) => x.stage === 'Closed Won')
          .reduce((s, r) => s + Number(r.amount), 0),
      )
    })
  })
}
