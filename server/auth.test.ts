import { analyticsChecks } from './analyticsChecks'
import { flowChecks } from './flowChecks'
import { builderChecks } from './builderChecks'
import { layoutChecks } from './layoutChecks'
import { workspaceChecks } from './workspaceChecks'
import { linkChecks } from './linkChecks'
import { objectChecks } from './objectChecks'
import { crmChecks } from './crmChecks'
import { it, expect, afterAll, beforeAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import { app } from './app'
import { db } from './security'
import type { Server } from 'node:http'
if (!process.env.DATABASE_URL?.includes('/valkarei_test'))
  throw Error('Use npm test')
let server: Server, base: string
beforeAll(async () => {
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', () => resolve(true)))
  const address = server.address()
  if (!address || typeof address === 'string') throw Error()
  base = 'http://127.0.0.1:' + address.port + '/api'
})
afterAll(async () => {
  server.close()
  await db.$disconnect()
})
const origin = process.env.APP_ORIGIN!
export async function call(
  path: string,
  status: number,
  cookie = '',
  body?: object,
  source = origin,
  override?: string,
  raw = false,
) {
  const res = await fetch(base + path, {
    method:
      override ??
      (body ? (path.startsWith('/admin/') ? 'PATCH' : 'POST') : 'GET'),
    headers: {
      cookie,
      origin: source,
      'X-Valkarei': '1',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  expect(res.status, path + ' ' + text.slice(0, 60)).toBe(status)
  expect(text).not.toMatch(/passwordHash|tokenHash|sessionId|\$2[aby]\$/i)
  if (cookie) expect(text).not.toContain(cookie.split('=')[1])
  const header = res.headers.get('set-cookie') || ''
  if (path === '/auth/login' && status === 200)
    expect(header).toMatch(/HttpOnly; SameSite=Strict/)
  return {
    data: raw ? text : text ? JSON.parse(text) : null,
    cookie: header.split(';')[0],
    requestId: res.headers.get('x-request-id'),
  }
}
const admin = {
  role: 'Admin',
  email: process.env.ADMIN_EMAIL!,
  password: process.env.ADMIN_INITIAL_PASSWORD!,
}
const demo = {
  role: 'Viewer',
  name: 'Morgan',
  email: randomUUID() + '@example.org',
}
const login = (body: object, status = 200) =>
  call('/auth/login', status, '', body)
crmChecks(call)
objectChecks(call)
linkChecks(call)
workspaceChecks(call)
layoutChecks(call)
builderChecks(call)
flowChecks(call)
analyticsChecks(call)
it('checks health and rejects malformed and cross-origin requests', async () => {
  expect((await call('/health', 200)).data.database).toBe('connected')
  await login({ ...demo, email: 'invalid' }, 400)
  await login({ ...demo, name: ' ' }, 400)
  await login({ ...demo, isActive: true }, 400)
  await call('/auth/login', 403, '', demo, 'https://example.org')
})
it('rejects incorrect password and reserved demo address', async () => {
  const failed = await login({ ...admin, password: 'incorrect' }, 401)
  await login({ ...demo, email: ' ' + admin.email.toUpperCase() + ' ' }, 401)
  expect(
    await db.auditLog.count({
      where: { requestId: failed.requestId!, action: 'LOGIN_FAILED' },
    }),
  ).toBe(1)
})
it.each(['Editor', 'Viewer'])(
  'persists %s and denies administration',
  async (role) => {
    const body = { ...demo, role, email: randomUUID() + '@example.org' }
    const { data, cookie } = await login({
      ...body,
      email: ' ' + body.email.toUpperCase() + ' ',
    })
    expect(data.authenticationType).toBe('DEMO')
    expect(data.permissions).toEqual(expect.arrayContaining(['records.read']))
    expect(data.permissions.includes('records.update')).toBe(role === 'Editor')
    expect(data.permissions).not.toContain('records.delete')
    expect(
      (await db.user.findUniqueOrThrow({ where: { email: body.email } })).id,
    ).toBe(data.id)
    expect((await login(body)).data.id).toBe(data.id)
    await login({ ...body, role: role === 'Viewer' ? 'Editor' : 'Viewer' }, 401)
    await login({ ...body, role: 'Admin' }, 400)
    for (const path of [
      '/admin/users',
      '/admin/users/' + data.id,
      '/admin/audit-logs',
    ])
      await call(path, 403, cookie)
    await call('/admin/users/' + data.id + '/role', 403, cookie, {
      role: 'EDITOR',
    })
    await call('/admin/users/' + data.id + '/status', 403, cookie, {
      isActive: false,
    })
    await call('/auth/change-password', 403, cookie, {})
  },
)
it('restores a session and records login and logout', async () => {
  const { cookie, data, requestId } = await login(demo)
  expect((await call('/auth/me', 200, cookie)).data.id).toBe(data.id)
  const end = await call('/auth/logout', 204, cookie, {})
  await call('/auth/me', 401, cookie)
  const events = await db.auditLog.findMany({
    where: { userId: data.id },
    orderBy: { timestamp: 'asc' },
  })
  expect(events.map((e) => e.action)).toEqual(['CREATE', 'LOGIN', 'LOGOUT'])
  expect(events.map((e) => e.requestId)).toEqual([
    requestId,
    requestId,
    end.requestId,
  ])
})
it('protects admin, enforces status, changes role, and audits changes', async () => {
  const { cookie, data } = await login(admin)
  const target = await login(demo)
  const path = '/admin/users/' + target.data.id
  await call('/admin/users', 200, cookie)
  await call(path, 200, cookie)
  await call('/admin/users/' + data.id + '/status', 403, cookie, {
    isActive: false,
  })
  await call('/admin/users/' + data.id + '/role', 403, cookie, {
    role: 'EDITOR',
  })
  await call(path + '/role', 400, cookie, { role: 'ADMIN' })
  const change = await call(path + '/role', 200, cookie, { role: 'EDITOR' })
  await call('/auth/me', 401, target.cookie)
  await login(demo, 401)
  const promoted = { ...demo, role: 'Editor' }
  const active = await login(promoted)
  await call(path + '/status', 200, cookie, { isActive: false })
  await call('/auth/me', 401, active.cookie)
  await login(promoted, 401)
  const logs = await call('/admin/audit-logs', 200, cookie)
  expect(logs.data).toContainEqual(
    expect.objectContaining({
      requestId: change.requestId,
      action: 'ROLE_CHANGE',
      userId: data.id,
      recordId: target.data.id,
    }),
  )
  expect(logs.data).toContainEqual(
    expect.objectContaining({
      action: 'UPDATE',
      recordId: target.data.id,
      afterValues: { role: 'EDITOR', isActive: false },
    }),
  )
})
it('expires sessions', async () => {
  const { cookie, data } = await login({
    ...demo,
    email: randomUUID() + '@example.org',
  })
  await db.session.updateMany({
    where: { userId: data.id },
    data: { expiresAt: new Date(0) },
  })
  await call('/auth/me', 401, cookie)
})
it('changes the password and revokes existing sessions', async () => {
  const { cookie } = await login(admin)
  const next = randomUUID()
  await call('/auth/change-password', 204, cookie, {
    currentPassword: admin.password,
    newPassword: next,
  })
  await call('/auth/me', 401, cookie)
  await login(admin, 401)
  await login({ ...admin, password: next })
}, 15000)
