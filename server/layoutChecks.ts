import { describe, it, beforeAll, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { db } from './security'
import type { call as http } from './auth.test'
import { placement, type FieldInfo } from '../src/layoutTypes'
export function layoutChecks(call: typeof http) {
  describe('Page layouts', () => {
    const tag = randomUUID().slice(0, 8)
    let admin: string, editor: string, viewer: string
    const path = '/layouts'
    const name = placement({
      key: 'name',
      label: 'Name',
      required: true,
      kind: 'Text',
    })
    const phone = { ...name, key: 'phone', label: 'Work line' }
    const sections = [
      { title: 'Contact', columns: 2, fields: [phone, { ...name, column: 2 }] },
      {
        title: 'Notes',
        columns: 1,
        fields: [
          { ...name, key: 'description', required: false, readOnly: true },
        ],
      },
    ]
    const body = { sections, active: true, isDefault: false, name: tag }
    const create = { ...body, objectKey: 'accounts' }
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
              : { role, name: role, email: role + tag + '@example.org' },
          )
        ).cookie
      admin = await login('Admin')
      editor = await login('Editor')
      viewer = await login('Viewer')
    })
    it('restricts management and allows session-scoped layout reads', async () => {
      await call(path, 401)
      for (const token of [editor, viewer]) {
        await call(path, 403, token)
        await call(path, 403, token, create)
        await call(path + '/effective/accounts', 200, token)
        await call(path + '/abc', 403, token, {}, undefined, 'PUT')
        await call(path + '/abc', 403, token, undefined, undefined, 'DELETE')
      }
    })
    it('rejects missing metadata, foreign fields, duplicate placements and unsafe defaults', async () => {
      for (const extra of [
        { objectKey: 'unknown' },
        { active: false, isDefault: true },
        { sections: [] },
        { sections: [{ ...sections[0], layoutId: tag }] },
        ...[
          [phone],
          [name, name],
          [name, { ...phone, key: 'lastName' }],
          [{ ...name, required: false }],
          [{ ...name, readOnly: true }],
          [{ ...name, column: 3 }],
          [name, { ...phone, visible: false }],
        ].map((fields) => ({ sections: [{ ...sections[0], fields }] })),
      ])
        await call(path, 400, admin, { ...create, ...extra })
    })
    it('saves ordered sections, clones, swaps defaults, checks versions, deletes and audits', async () => {
      const first = (
        await call(path, 201, admin, { ...create, isDefault: true })
      ).data
      const url = path + '/' + first.id
      const read = async () =>
        (await call(path + '/effective/accounts', 200, viewer)).data.sections
      try {
        expect(await read()).toEqual(sections)
        await call('/accounts', 400, editor, { name: tag })
        expect(await db.account.count({ where: { name: tag } })).toBe(0)
        await call(
          url + '?version=1',
          409,
          admin,
          undefined,
          undefined,
          'DELETE',
        )
        const copy = (
          await call(url + '/clone', 201, admin, {
            name: tag + ' copy',
            version: 1,
          })
        ).data
        expect(copy.active).toBe(false)
        expect(copy.sections[0].fields[1].column).toBe(2)
        const changed = {
          ...body,
          name: tag + ' renamed',
          version: 1,
          isDefault: true,
          sections: [...sections].reverse(),
        }
        const put = (id: string, status: number, data: object) =>
          call(path + '/' + id, status, admin, data, undefined, 'PUT')
        await put(copy.id, 200, changed)
        expect(await read()).toEqual(changed.sections)
        expect(
          (await db.pageLayout.findUniqueOrThrow({ where: { id: first.id } }))
            .defaultFor,
        ).toBeNull()
        await put(copy.id, 409, changed)
        await put(copy.id, 200, {
          ...changed,
          version: 2,
          isDefault: false,
          active: false,
        })
        expect(await read()).toBeNull()
        await call(
          path + '/' + copy.id + '?version=3',
          204,
          admin,
          undefined,
          undefined,
          'DELETE',
        )
        const events = await db.auditLog.findMany({
          where: { recordId: { in: [copy.id, first.id] } },
        })
        for (const msg of [
          'Created',
          'Updated',
          'Cloned',
          'Activated',
          'Deactivated',
          'Deleted',
          'Changed default',
          'Restored',
        ])
          expect(
            events.some((e) => e.changeSummary.startsWith(msg)),
            msg,
          ).toBe(true)
        expect(
          await db.layoutSection.count({ where: { layoutId: copy.id } }),
        ).toBe(0)
      } finally {
        await db.pageLayout.deleteMany({
          where: { objectKey: 'accounts', name: { startsWith: tag } },
        })
      }
    })
    it('supports every standard object and immutable object assignment', async () => {
      for (const objectKey of [
        'leads',
        'accounts',
        'contacts',
        'opportunities',
      ]) {
        const fields: FieldInfo[] = (
          await call(path + '/fields/' + objectKey, 200, admin)
        ).data
        const input = {
          ...body,
          objectKey,
          name: 'All ' + tag,
          sections: [
            {
              title: 'Details',
              columns: 2,
              fields: fields.map((f, i) => placement(f, (i % 2) + 1)),
            },
          ],
        }
        const row = (await call(path, 201, admin, input)).data
        await call(
          path + '/' + row.id,
          400,
          admin,
          { ...input, version: 1 },
          undefined,
          'PUT',
        )
      }
    })
    it('enforces custom fields and links without changing metadata', async () => {
      const key = (
        await call('/objects', 201, admin, {
          label: 'Press',
          plural: 'Presses ' + tag,
          key: 'press' + tag,
        })
      ).data.id
      await call('/objects/' + key + '/fields', 201, admin, {
        label: 'Site',
        key: 'site',
        kind: 'Text',
      })
      await call('/relationships/' + key, 201, admin, {
        kind: 'LOOKUP',
        required: false,
        enabled: true,
        policy: 'SET_NULL',
        multiple: true,
        label: 'Sponsor',
        key: 'sponsor',
        target: 'accounts',
      })
      const info: FieldInfo[] = (
        await call(path + '/fields/' + key, 200, admin)
      ).data
      expect(info.map((f) => f.key)).toContain('link:sponsor')
      const fields = info.map((f) => ({ ...placement(f), required: true }))
      await call(path, 201, admin, {
        ...body,
        isDefault: true,
        objectKey: key,
        sections: [{ title: 'Overview', columns: 1, fields }],
      })
      const url = '/custom/' + key + '/records'
      await call(url, 400, editor, { values: { name: tag, site: 'Main' } })
      const parent = (await call('/accounts', 201, admin, { name: tag })).data
      await call(url, 201, editor, {
        values: { name: tag, site: 'Main' },
        links: { sponsor: parent.id },
      })
      expect(
        (
          await db.customField.findFirstOrThrow({
            where: { objectId: key, key: 'site' },
          })
        ).required,
      ).toBe(false)
    })
  })
}
