import { describe, it, beforeAll, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { db } from './security'
import type { call as http } from './auth.test'
export function linkChecks(call: typeof http) {
  describe('Relationship engine', () => {
    let admin: string,
      editor: string,
      viewer: string,
      src: string,
      target: string,
      records: string,
      config: string,
      parent: string,
      other: string,
      account: string,
      master: string,
      lookup: string,
      child: string
    const tag = randomUUID().slice(0, 8)
    const put = (url: string, status: number, cookie: string, body: object) =>
      call(url, status, cookie, body, undefined, 'PUT')
    const patch = (url: string, status: number, body: object, cookie = admin) =>
      call(url, status, cookie, body, undefined, 'PATCH')
    const del = (url: string, status: number, cookie = admin) =>
      call(url, status, cookie, undefined, undefined, 'DELETE')
    const input = {
      kind: 'LOOKUP',
      required: false,
      enabled: true,
      policy: 'SET_NULL',
      multiple: true,
      label: 'Sponsor',
      key: 'sponsor',
      target: 'accounts',
    }
    beforeAll(async () => {
      const login = async (role: string) =>
        (
          await call(
            '/auth/login',
            200,
            '',
            role === 'Admin'
              ? {
                  role,
                  email: process.env.ADMIN_EMAIL,
                  password: process.env.ADMIN_INITIAL_PASSWORD,
                }
              : { role, email: randomUUID() + '@example.org', name: 'River' },
          )
        ).cookie
      admin = await login('Admin')
      viewer = await login('Viewer')
      editor = await login('Editor')
      const object = async (key: string) =>
        (
          await call('/objects', 201, admin, {
            label: key,
            plural: key + 's ' + tag,
            key: key + tag,
          })
        ).data.id
      src = await object('Panel')
      target = await object('Installation')
      config = '/relationships/' + src
      records = '/custom/' + src + '/records'
      const create = async (name: string) =>
        (
          await call('/custom/' + target + '/records', 201, editor, {
            values: { name },
          })
        ).data.id
      parent = await create('Maple wind')
      other = await create('Glacier hill')
      account = (
        await call('/accounts', 201, editor, { name: 'Copper Delta ' + tag })
      ).data.id
    })
    it('requires configuration permission and validates definitions', async () => {
      await call(config, 401)
      for (const c of [viewer, editor]) await call(config, 403, c, input)
      await call(config, 400, admin, { ...input, target: src })
      await call(config, 400, admin, { ...input, target: 'invalid' })
      await call(config, 400, admin, { ...input, required: true })
      await call(config, 400, admin, { ...input, kind: 'MASTER_DETAIL' })
      await call(config, 400, admin, { ...input, policy: 'CASCADE' })
      await call(config, 400, admin, { ...input, key: 'name' })
      expect(
        (await call('/relationships/contacts', 200, admin)).data[0].builtin,
      ).toBe(true)
    })
    it('creates metadata and protects names and targets', async () => {
      master = (
        await call(config, 201, admin, {
          ...input,
          kind: 'MASTER_DETAIL',
          required: true,
          policy: 'RESTRICT',
          key: 'plant',
          label: 'Plant',
          target,
        })
      ).data.id
      lookup = (await call(config, 201, admin, input)).data.id
      await call(config, 409, admin, input)
      await call('/objects/' + src + '/fields', 409, admin, {
        label: 'Sponsor',
        key: 'sponsor',
        kind: 'Text',
      })
      await patch(config + '/' + master, 400, { target: 'leads' })
      await patch(config + '/' + lookup, 403, { enabled: false }, editor)
      await patch(config + '/' + lookup, 200, { label: 'Customer' })
      await patch('/objects/' + target, 409, { enabled: false })
      await call('/relationships/' + target, 400, admin, {
        ...input,
        target: src,
        required: true,
        policy: 'RESTRICT',
      })
    })
    it('validates master, target type, permissions and transaction rollback', async () => {
      const values = { name: 'Quartz' }
      await call(records, 400, editor, { values })
      await call(records, 404, editor, { values, links: { plant: account } })
      await call(records, 404, editor, {
        values,
        links: { plant: parent, sponsor: other },
      })
      await call(records, 403, viewer, { values, links: { plant: parent } })
      expect((await call(records, 200, viewer)).data.total).toBe(0)
      child = (
        await call(records, 201, editor, { values, links: { plant: parent } })
      ).data.id
      await put(records + '/' + child, 400, editor, {
        values: {},
        links: { plant: null },
      })
      await put(records + '/' + child, 403, viewer, {
        values: {},
        links: { plant: other },
      })
      await del('/custom/' + target + '/records/' + parent, 409)
    })
    it('can link, clear, reparent and search by related names', async () => {
      const path = records + '/' + child
      await put(path, 200, editor, {
        values: {},
        links: { plant: other, sponsor: account },
      })
      expect((await call(path, 200, viewer)).data.links.plant.name).toBe(
        'Glacier hill',
      )
      expect((await call(records + '?q=Copper', 200, viewer)).data.total).toBe(
        1,
      )
      expect((await call(records + '?q=Glacier', 200, viewer)).data.total).toBe(
        1,
      )
      await put(path, 200, editor, { values: {}, links: { sponsor: null } })
      expect((await call(path, 200, viewer)).data.links.sponsor).toBeUndefined()
      await put(path, 200, editor, { values: {}, links: { sponsor: account } })
    })
    it('limits one-to-one targets and pages incoming references', async () => {
      await patch(config + '/' + master, 200, { multiple: false })
      const data = { values: { name: 'Second' }, links: { plant: other } }
      await call(records, 409, editor, data)
      await patch(config + '/' + master, 200, { multiple: true })
      await call(records, 201, editor, data)
      const path = records + '?relation=' + master + '&related='
      expect((await call(path + parent, 200, viewer)).data.total).toBe(0)
      const result = await call(
        path + other + '&pageSize=1&page=2',
        200,
        viewer,
      )
      expect(result.data.total).toBe(2)
      expect(result.data.items).toHaveLength(1)
      const incoming = '/relationships/' + target + '/' + other + '/incoming'
      await call(incoming, 401)
      expect((await call(incoming, 200, viewer)).data[0].id).toBe(master)
      await patch(config + '/' + master, 409, { multiple: false })
    })
    it('rejects disabled metadata and unavailable targets', async () => {
      await patch(config + '/' + lookup, 200, { enabled: false })
      await put(records + '/' + child, 400, editor, {
        values: {},
        links: { sponsor: account },
      })
      expect(
        (await call(records + '/' + child, 200, viewer)).data.links.sponsor,
      ).toBeUndefined()
      await patch(config + '/' + lookup, 200, { enabled: true })
      await patch(config + '/' + master, 200, { enabled: false })
      await call(records, 409, editor, { values: { name: 'No orphan' } })
      await patch('/objects/' + target, 200, { enabled: false })
      await put(records + '/' + child, 400, editor, {
        values: {},
        links: { plant: parent },
      })
      await call(
        '/relationships/' + target + '/' + parent + '/incoming',
        404,
        viewer,
      )
      await patch('/objects/' + target, 200, { enabled: true })
      await patch(config + '/' + master, 200, { enabled: true })
    })
    it('restricts, clears optional links and audits parent changes', async () => {
      await del('/accounts/' + account, 403, editor)
      await patch(config + '/' + lookup, 200, { policy: 'RESTRICT' })
      await del('/accounts/' + account, 409)
      await patch(config + '/' + lookup, 200, { policy: 'SET_NULL' })
      await del('/accounts/' + account, 204)
      expect(
        (await call(records + '/' + child, 200, viewer)).data.links.sponsor,
      ).toBeUndefined()
      const events = await db.auditLog.findMany({ where: { recordId: child } })
      expect(
        events.some((e) => e.changeSummary === 'Cleared Customer (sponsor)'),
      ).toBe(true)
      expect(
        events.some((e) => e.changeSummary === 'Changed Plant (plant)'),
      ).toBe(true)
      expect(
        await db.auditLog.count({ where: { recordId: lookup } }),
      ).toBeGreaterThan(3)
    })
  })
}
