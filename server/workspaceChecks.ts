import { it, describe, beforeAll, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import type { call as http } from './auth.test'
import { db } from './security'
export function workspaceChecks(call: typeof http) {
  describe('Integrated workspace', () => {
    let admin: string, viewer: string, editor: string, editorId: string
    beforeAll(async () => {
      const login = (role: string) =>
        call(
          '/auth/login',
          200,
          '',
          role === 'Admin'
            ? {
                role,
                email: process.env.ADMIN_EMAIL,
                password: process.env.ADMIN_INITIAL_PASSWORD,
              }
            : { role, email: randomUUID() + '@example.org', name: 'Morgan' },
        )
      admin = (await login('Admin')).cookie
      viewer = (await login('Viewer')).cookie
      const user = await login('Editor')
      editor = user.cookie
      editorId = user.data.id
    })
    it('records user registration once and keeps permission changes bounded and auditable', async () => {
      expect(
        await db.auditLog.count({
          where: { recordId: editorId, module: 'Users', action: 'CREATE' },
        }),
      ).toBe(1)
      const url = '/admin/permissions/EDITOR'
      const normal = { create: true, update: true }
      await call('/admin/permissions', 403, viewer)
      await call(url, 403, editor, normal)
      await call(url, 400, admin, { ...normal, delete: true })
      const account = (
        await call('/accounts', 201, admin, { name: 'Permissions check' })
      ).data
      try {
        const denied = await call(url, 200, admin, {
          create: false,
          update: false,
        })
        await call('/accounts', 403, editor, { name: 'Test' })
        await call(
          '/accounts/' + account.id,
          403,
          editor,
          { name: 'Test' },
          undefined,
          'PUT',
        )
        await call('/accounts/' + account.id, 200, editor)
        expect(
          await db.auditLog.count({
            where: {
              requestId: denied.requestId!,
              action: 'PERMISSION_CHANGE',
            },
          }),
        ).toBe(1)
      } finally {
        await call(url, 200, admin, normal)
      }
      await call(
        '/accounts/' + account.id,
        200,
        editor,
        { name: 'Restored' },
        undefined,
        'PUT',
      )
      await call(
        '/accounts/' + account.id,
        204,
        admin,
        undefined,
        undefined,
        'DELETE',
      )
    })
    it('scopes recent views to the session user and projects only live CRM activity', async () => {
      const name = 'Quay ' + randomUUID()
      const { data } = await call('/accounts', 201, admin, { name })
      const view = { recordId: data.id, module: 'accounts' }
      await call('/workspace/views', 401, '', view)
      await call('/workspace/views', 400, viewer, { ...view, userId: editorId })
      await call('/workspace/views', 204, viewer, view)
      await call('/workspace/views', 204, viewer, view)
      const recent = (await call('/workspace/recent', 200, viewer)).data
      expect(recent.records.map((r: { name: string }) => r.name)).toEqual([
        name,
      ])
      expect(recent.activity[0]).toMatchObject({ name, action: 'CREATE' })
      expect(recent.activity[0]).not.toHaveProperty('userEmailSnapshot')
      expect(
        (await call('/workspace/recent', 200, editor)).data.records,
      ).toHaveLength(0)
      expect(
        (
          await call(
            '/workspace/search?q=' + encodeURIComponent(name),
            200,
            viewer,
          )
        ).data[0].id,
      ).toBe(data.id)
      await call(
        '/accounts/' + data.id,
        204,
        admin,
        undefined,
        undefined,
        'DELETE',
      )
      expect(
        (await call('/workspace/recent', 200, viewer)).data.records,
      ).toHaveLength(0)
    })
    it('excludes hidden values and disabled custom objects from search, views and activity', async () => {
      const key = 'hidden_' + randomUUID().slice(0, 8)
      const obj = (
        await call('/objects', 201, admin, {
          key,
          label: key,
          plural: key + 's',
        })
      ).data
      const token = randomUUID()
      await call('/objects/' + obj.id + '/fields', 201, admin, {
        key: 'private_detail',
        label: 'Private',
        kind: 'Text',
        visible: false,
        searchable: true,
        defaultValue: token,
      })
      const row = (
        await call('/custom/' + obj.id + '/records', 201, editor, {
          values: { name: key },
        })
      ).data
      await call('/workspace/views', 204, viewer, {
        module: obj.id,
        recordId: row.id,
      })
      expect(
        (await call('/workspace/search?q=' + token, 200, viewer)).data,
      ).toHaveLength(0)
      expect(
        (await call('/workspace/search?q=' + key, 200, viewer)).data[0].id,
      ).toBe(row.id)
      await call(
        '/objects/' + obj.id,
        200,
        admin,
        { enabled: false },
        undefined,
        'PATCH',
      )
      expect(
        (await call('/workspace/search?q=' + key, 200, viewer)).data,
      ).toHaveLength(0)
      expect(
        JSON.stringify((await call('/workspace/recent', 200, viewer)).data),
      ).not.toContain(key)
    })
    it('seeds standard and custom examples idempotently and verifies their links after API process restarts', async () => {
      await call('/demo', 200, admin, { includeCustom: true })
      expect(
        (await call('/demo', 200, admin, { includeCustom: true })).data,
      ).toEqual({
        leads: 0,
        accounts: 0,
        contacts: 0,
        opportunities: 0,
        custom: 0,
      })
      const where = { demoData: true, demoKey: { not: null } }
      const contacts = await db.contact.findMany({
        where,
        include: { account: true },
      })
      expect(contacts).toHaveLength(20)
      expect(contacts.every((c) => c.account?.demoData)).toBe(true)
      const deals = await db.opportunity.findMany({
        where,
        include: { account: true, primaryContact: true },
      })
      expect(deals).toHaveLength(12)
      expect(
        deals.every(
          (d) =>
            d.account?.demoData && d.primaryContact?.accountId === d.accountId,
        ),
      ).toBe(true)
      const records = await db.crmRecord.findMany({
        where,
        include: { links: { include: { account: true } } },
      })
      expect(records).toHaveLength(3)
      expect(records.every((r) => r.links[0].account?.demoData)).toBe(true)
      const probe = `
import {app} from './server/app.ts'
import {db} from './server/security.ts'
const server=app.listen(0,'127.0.0.1')
await new Promise(r=>server.once('listening',r))
const base='http://127.0.0.1:'+server.address().port+'/api'
const login=await fetch(base+'/auth/login',{method:'POST',headers:{origin:process.env.APP_ORIGIN,'X-Valkarei':'1','Content-Type':'application/json'},body:JSON.stringify({role:'Admin',email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_INITIAL_PASSWORD})})
const headers={cookie:login.headers.get('set-cookie').split(';')[0]}
const hits=await(await fetch(base+'/workspace/search?q=Warehouse%20rollout',{headers})).json()
const item=await(await fetch(base+'/custom/'+hits[0].module+'/records/'+hits[0].id,{headers})).json()
console.log(JSON.stringify([item.id,item.links.client.id]))
await fetch(base+'/auth/logout',{method:'POST',headers:{...headers,origin:process.env.APP_ORIGIN,'X-Valkarei':'1'}})
server.close()
await db.$disconnect()
`
      const run = () =>
        JSON.parse(
          execFileSync(
            process.execPath,
            ['--import', 'tsx', '--input-type=module', '-e', probe],
            { encoding: 'utf8', timeout: 15000 },
          ),
        )
      const first = run()
      expect(first).toEqual(run())
      expect(records.map((r) => [r.id, r.links[0].accountId])).toContainEqual(
        first,
      )
    }, 40000)
  })
}
