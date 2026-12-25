import { describe, it, expect, beforeAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { call as http } from './auth.test'
import { db } from './security'
import { makeBlock, type Blueprint, type Live } from '../src/builderModel'
export function builderChecks(call: typeof http) {
  describe('Lightning App Builder', () => {
    const tag = randomUUID().slice(0, 8),
      path = '/builder'
    let admin: string, editor: string, viewer: string
    const metric = makeBlock('KPI Card', '', 'leads')
    const page: Blueprint = {
      kind: 'APP',
      target: '',
      name: 'Desk ' + tag,
      audience: 'All',
      blocks: [metric],
    }
    const live = async (token = viewer): Promise<Live[]> =>
      (await call(path + '/live', 200, token)).data
    const remove = (key: string, version: number, status = 204) =>
      call(
        path + '/' + key + '?version=' + version,
        status,
        admin,
        undefined,
        undefined,
        'DELETE',
      )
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
              : { role, name: role, email: tag + role + '@example.org' },
          )
        ).cookie
      admin = await login('Admin')
      editor = await login('Editor')
      viewer = await login('Viewer')
    })
    it('protects each metadata route while allowing authenticated live reads', async () => {
      const account = (await call('/accounts', 201, admin, { name: tag })).data
      const row = (await call(path, 201, admin, { page })).data
      for (const token of ['', editor, viewer]) {
        const deny = token ? 403 : 401
        for (const [suffix, method] of [
          ['', 'GET'],
          ['', 'POST'],
          ['/preview', 'POST'],
          ['/' + row.id, 'GET'],
          ['/' + row.id, 'PUT'],
          ['/' + row.id, 'DELETE'],
          ...['activate', 'deactivate', 'clone', 'restore'].map((a) => [
            '/' + row.id + '/' + a,
            'POST',
          ]),
        ])
          await call(
            path + suffix,
            deny,
            token,
            method === 'GET' ? undefined : {},
            undefined,
            method,
          )
        for (const suffix of [
          '/live',
          '/sources',
          '/activity/accounts/' + account.id,
        ])
          await call(path + suffix, token ? 200 : 401, token)
      }
      await remove(row.id, 1)
    })
    it('rejects invalid fields, sources, types, cycles, nesting, unrelated links and extra properties', async () => {
      const card = makeBlock('Card', '', '')
      for (const b of [
        { ...metric, columns: ['unknown'] },
        { ...metric, sort: 'oops' },
        { ...metric, source: 'missing' },
        { ...metric, type: 'Unknown' },
        { ...metric, script: 'invalid' },
        { ...metric, filter: 'status', value: 'invalid' },
        { ...metric, parent: randomUUID() },
        { ...card, parent: card.id },
        makeBlock('Record Details', '', ''),
      ])
        await call(path, 400, admin, { page: { ...page, blocks: [b] } })
      for (const blocks of [
        [metric, metric],
        [metric, { ...card, parent: metric.id }],
      ])
        await call(path, 400, admin, { page: { ...page, blocks } })
      await call(path, 400, admin, {
        page: { ...page, kind: 'RECORD', target: 'unknown' },
      })
      await call(path, 400, admin, {
        page: {
          ...page,
          kind: 'RECORD',
          target: 'accounts',
          blocks: [
            {
              ...makeBlock('Related Lists', '', 'contacts'),
              relation: 'missing',
            },
          ],
        },
      })
      await call(path, 400, admin, {
        page: { ...page, blocks: [] },
        activate: true,
      })
    })
    it('previews without storing pages or releases', async () => {
      const counts = () =>
        Promise.all([
          db.builderPage.count(),
          db.builderRelease.count(),
          db.crmRecord.count(),
          db.lead.count(),
        ])
      const before = await counts()
      expect((await call(path + '/preview', 200, admin, page)).data).toEqual(
        page,
      )
      expect(await counts()).toEqual(before)
    })
    it('separates drafts and live versions, restores, clones, retires and audits', async () => {
      const row = (await call(path, 201, admin, { page })).data,
        url = path + '/' + row.id
      const read = async () => (await live()).find((p) => p.id === row.id)?.page
      expect(await read()).toBeUndefined()
      await call(url + '/activate', 200, admin, { version: 1 })
      expect(await read()).toEqual(page)
      await remove(row.id, 2, 409)
      const changed = { ...page, name: 'Updated ' + tag }
      await call(
        url,
        200,
        admin,
        { version: 2, page: changed },
        undefined,
        'PUT',
      )
      await call(url, 409, admin, { version: 2, page }, undefined, 'PUT')
      expect(await read()).toEqual(page)
      await call(url + '/activate', 200, admin, { version: 3 })
      expect(await read()).toEqual(changed)
      const restored = (
        await call(url + '/restore', 200, admin, { version: 4, release: 2 })
      ).data
      expect(restored.draft).toEqual(page)
      expect(restored.releases).toHaveLength(2)
      expect(await read()).toEqual(changed)
      const copy = (
        await call(url + '/clone', 201, admin, {
          name: 'Copy ' + tag,
          version: 5,
        })
      ).data
      expect(copy.draft.blocks).toEqual(page.blocks)
      expect(copy.slot).toBeNull()
      await call(url + '/deactivate', 200, admin, { version: 5 })
      expect(await read()).toBeUndefined()
      await remove(copy.id, 1)
      await remove(row.id, 6)
      const events = await db.auditLog.findMany({
        where: { recordId: { in: [row.id, copy.id] } },
      })
      for (const part of [
        'created',
        'activated',
        'updated',
        'version restored',
        'cloned',
        'deactivated',
        'deleted',
        'Assignment changed',
      ])
        expect(
          events.some(
            (e) => e.changeSummary.includes(part) && e.userId === row.createdBy,
          ),
        ).toBe(true)
    })
    it('projects audience and nested visibility for editor and viewer', async () => {
      const card = { ...makeBlock('Card', '', ''), visibility: 'Admin' }
      const blocks = [
        card,
        { ...metric, parent: card.id },
        {
          ...makeBlock('Record Counter', '', 'accounts'),
          visibility: 'Writers',
        },
        makeBlock('Pipeline Summary', '', ''),
      ]
      const row = (
        await call(path, 201, admin, {
          page: { ...page, blocks },
          activate: true,
        })
      ).data
      for (const [token, count] of [
        [admin, 4],
        [editor, 2],
        [viewer, 1],
      ] as const)
        expect(
          (await live(token)).find((x) => x.id === row.id)?.page.blocks,
        ).toHaveLength(count)
      await call(path + '/' + row.id + '/deactivate', 200, admin, {
        version: 2,
      })
      await remove(row.id, 3)
    })
    it('replaces home assignment atomically and preserves previous version', async () => {
      const home = { ...page, kind: 'HOME', audience: 'Admin' }
      const create = async () =>
        (await call(path, 201, admin, { page: home, activate: true })).data
      const one = await create(),
        two = await create()
      expect(
        (await live(admin))
          .filter((x) => x.slot === 'HOME:Admin')
          .map((x) => x.id),
      ).toEqual([two.id])
      expect((await live()).some((x) => x.id === two.id)).toBe(false)
      expect(
        (await call(path + '/' + one.id, 200, admin)).data.releases,
      ).toHaveLength(1)
      await call(path + '/' + two.id + '/deactivate', 200, admin, {
        version: 2,
      })
      await remove(one.id, 3)
      await remove(two.id, 3)
    })
    it('assigns Record and List pages to standard and dynamic objects', async () => {
      const obj = (
        await call('/objects', 201, admin, {
          label: 'Meter',
          plural: 'Meters ' + tag,
          key: 'meter' + tag,
        })
      ).data
      for (const target of [
        'leads',
        'accounts',
        'contacts',
        'opportunities',
        obj.id,
      ])
        for (const kind of ['RECORD', 'LIST']) {
          const block = makeBlock(
            kind === 'LIST' ? 'Data Table' : 'Record Details',
            '',
            target,
          )
          const draft = { ...page, kind, target, blocks: [block] }
          const row = (
            await call(path, 201, admin, { page: draft, activate: true })
          ).data
          expect(
            (await live()).find((x) => x.slot === kind + ':' + target)?.page,
          ).toEqual(draft)
          await call(path + '/' + row.id + '/deactivate', 200, admin, {
            version: 2,
          })
          await remove(row.id, 3)
        }
    }, 20000)
  })
}
