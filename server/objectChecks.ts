import { beforeAll, it, expect, describe } from 'vitest'
import { randomUUID } from 'node:crypto'
import { db } from './security'
import type { call as http } from './auth.test'
import { normalize } from './definitions'
import { types } from '../src/customTypes'
export function objectChecks(call: typeof http) {
  describe('Object Manager', () => {
    const key = 'assets_' + randomUUID().replaceAll('-', '')
    const input = {
      label: 'Asset',
      plural: 'Assets ' + key.slice(-8),
      key,
      nameLabel: 'Asset number',
      nameType: 'Auto Number',
    }
    let admin: string,
      editor: string,
      viewer: string,
      path: string,
      records: string,
      fid: string,
      rid: string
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
              : { name: 'Alex', email: randomUUID() + '@example.org', role },
          )
        ).cookie
      admin = await login('Admin')
      editor = await login('Editor')
      viewer = await login('Viewer')
    })
    const patch = (url: string, status: number, body: object, cookie = admin) =>
      call(url, status, cookie, body, undefined, 'PATCH')
    const put = (url: string, status: number, body: object, cookie = editor) =>
      call(url, status, cookie, body, undefined, 'PUT')
    const del = (cookie: string, status: number) =>
      call(records + '/' + rid, status, cookie, undefined, undefined, 'DELETE')
    it('protects standard objects and rejects invalid or reserved definitions', async () => {
      await call('/objects', 401)
      const standard = (await call('/objects/leads', 200, admin)).data
      expect(standard.standard).toBe(true)
      await patch('/objects/leads', 400, { enabled: false })
      for (const reserved of ['LEADS', 'a b', '9bad', 'user', 'constructor'])
        await call('/objects', 400, admin, { ...input, key: reserved })
    })
    it('creates a protected name and rejects duplicate API names', async () => {
      const obj = (await call('/objects', 201, admin, input)).data
      path = '/objects/' + obj.id
      records = '/custom/' + obj.id + '/records'
      expect(obj.fields[0].kind).toBe('Auto Number')
      await patch(path + '/fields/' + obj.fields[0].id, 403, { enabled: false })
      await call('/objects', 409, admin, {
        ...input,
        key: key.toUpperCase(),
        plural: 'Alternate ' + key,
      })
      await call('/objects', 409, admin, { ...input, key: key + '_other' })
      await patch(path, 409, { plural: 'Leads' })
      await patch(path, 200, { description: 'Equipment inventory' })
      expect((await call(path, 200, admin)).data.description).toBe(
        'Equipment inventory',
      )
    })
    it('rejects malformed configuration and creates fields', async () => {
      const url = path + '/fields'
      const f = {
        label: 'Region',
        kind: 'Picklist',
        key: 'region',
        required: true,
        options: ['West', 'East'],
        searchable: true,
      }
      await call(url, 400, admin, { ...f, options: [] })
      await call(url, 400, admin, { ...f, defaultValue: 'South' })
      await call(url, 400, admin, { ...f, key: 'ownerId' })
      await call(url, 400, admin, { ...f, kind: 'Code' })
      fid = (await call(url, 201, admin, f)).data.id
      await call(url, 409, admin, f)
      await call(url, 201, admin, {
        label: 'Identifier',
        key: 'serial',
        kind: 'Text',
        unique: true,
        searchable: true,
      })
      await call(url, 201, admin, {
        label: 'Cost',
        key: 'cost',
        kind: 'Currency',
        defaultValue: 9.99,
      })
      await call(url, 201, admin, {
        label: 'Internal',
        key: 'internal',
        kind: 'Text',
        visible: false,
        defaultValue: 'Private',
      })
    })
    it('validates all supported field types', () => {
      const samples = [
        'alpha',
        'short',
        'long',
        'a@example.org',
        '+1 202 555 0123',
        'https://example.org',
        1,
        1.5,
        10.55,
        50,
        false,
        '2026-01-01',
        '2026-01-01T00:00:00Z',
        'A',
        ['A'],
        '000001',
      ]
      types.forEach((kind, i) => {
        const f = { kind, label: 'Value', options: ['A'], required: true }
        expect(normalize(f, samples[i])).not.toBeNull()
        expect(() => normalize(f, {})).toThrow()
      })
    })
    it('enforces required values, types, defaults, uniqueness and persistence', async () => {
      for (const values of [
        {},
        { region: 'South' },
        { region: 'West', name: 'fake' },
        { region: 'West', internal: 'x' },
        { region: 'West', cost: '12' },
      ])
        await call(records, 400, editor, { values })
      const row = (
        await call(records, 201, editor, {
          values: { region: 'West', serial: 'Alpha' },
        })
      ).data
      rid = row.id
      expect(row.values).toEqual({
        name: '000001',
        region: 'West',
        serial: 'Alpha',
        cost: 9.99,
      })
      expect(
        (await db.crmRecord.findUniqueOrThrow({ where: { id: rid } })).values,
      ).toMatchObject({ internal: 'Private' })
      await call(records, 409, editor, {
        values: { region: 'West', serial: 'Alpha' },
      })
      await call(records, 201, admin, {
        values: { region: 'East', serial: 'Beta' },
      })
      await put(records + '/' + rid, 200, { values: { cost: 50 } })
      expect(
        (await call(records + '/' + rid, 200, viewer)).data.values.cost,
      ).toBe(50)
    })
    it('searches, filters, sorts and pages in PostgreSQL', async () => {
      expect((await call(records + '?q=alpha', 200, viewer)).data.total).toBe(1)
      expect(
        (await call(records + '?field=region&filter=East', 200, viewer)).data
          .items[0].values.serial,
      ).toBe('Beta')
      expect(
        (
          await call(
            records + '?sort=cost&order=asc&pageSize=1&page=2',
            200,
            viewer,
          )
        ).data.items[0].id,
      ).toBe(rid)
      await call(records + '?sort=internal', 400, viewer)
    })
    it.each(['Editor', 'Viewer'])(
      'blocks %s configuration and deletion',
      async (role) => {
        const cookie = role === 'Editor' ? editor : viewer
        await call('/objects', 403, cookie)
        await call('/objects', 403, cookie, input)
        await patch(path, 403, { enabled: false }, cookie)
        await call(path + '/fields', 403, cookie, {})
        await patch(path + '/fields/' + fid, 403, { visible: false }, cookie)
        if (cookie === viewer) {
          await call(records, 403, cookie, { values: { region: 'West' } })
          await put(records + '/' + rid, 403, { values: {} }, cookie)
        }
        await del(cookie, 403)
      },
    )
    it('protects existing values through field and object state changes', async () => {
      const field = path + '/fields/' + fid
      await patch(field, 400, { options: ['North'] })
      await patch(field, 200, { enabled: false })
      expect(
        (await call(records + '/' + rid, 200, viewer)).data.values.region,
      ).toBeUndefined()
      await put(records + '/' + rid, 400, { values: { region: 'East' } })
      await patch(field, 200, { enabled: true, label: 'Area' })
      expect(
        (await call(records + '/' + rid, 200, viewer)).data.values.region,
      ).toBe('West')
      await patch(path, 200, { enabled: false })
      await call(records, 404, viewer)
      await call(records, 404, editor, { values: { region: 'West' } })
      await patch(path, 200, { enabled: true })
    })
    it('rolls back incompatible required fields, fills defaults and respects hidden navigation', async () => {
      const code = {
        label: 'Batch',
        kind: 'Text',
        key: 'batch',
        required: true,
      }
      await call(path + '/fields', 400, admin, code)
      await call(path + '/fields', 201, admin, {
        ...code,
        defaultValue: 'First',
      })
      expect(
        (await call(records + '/' + rid, 200, viewer)).data.values.batch,
      ).toBe('First')
      await patch(path, 200, { navigation: false, searchable: false })
      await call(records + '?q=a', 400, editor)
      expect((await call(path, 200, admin)).data.navigation).toBe(false)
      await call(records, 200, viewer)
    })
    it('audits changes and deletes as Admin', async () => {
      await del(admin, 204)
      await call(records + '/' + rid, 404, admin)
      const events = await db.auditLog.findMany({ where: { module: key } })
      expect(
        events.filter((e) => e.recordId === rid).map((e) => e.action),
      ).toEqual(expect.arrayContaining(['CREATE', 'UPDATE', 'DELETE']))
      expect(
        events.some(
          (e) => e.recordId === fid && e.action === 'CONFIGURATION_CHANGE',
        ),
      ).toBe(true)
      expect(JSON.stringify(events)).not.toContain('Private')
    })
  })
}
