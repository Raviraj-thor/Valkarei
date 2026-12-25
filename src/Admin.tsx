import { PermissionSettings } from './PermissionSettings'
import { Demo } from './Records'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { request } from './api'
import type { Profile } from './Login'
type Account = Profile & {
  id: string
  isActive: boolean
  authenticationType: string
}
type EventRow = {
  id: string
  timestamp: string
  action: string
  changeSummary: string
  userNameSnapshot: string | null
  userEmailSnapshot: string | null
  roleSnapshot: string | null
  recordName: string | null
  requestId: string
}
export function Admin({ path }: { path: string }) {
  const [users, setUsers] = useState<Account[]>([])
  const [events, setEvents] = useState<EventRow[]>([])
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  useEffect(() => {
    if (path === '/setup') return
    wait(true)
    const load =
      path === '/users'
        ? request<Account[]>('admin/users').then(setUsers)
        : request<EventRow[]>('admin/audit-logs').then(setEvents)
    load.catch((e) => fail(e.message)).finally(() => wait(false))
  }, [path])
  async function change(user: Account, field: 'role' | 'status') {
    const data =
      field === 'role'
        ? { role: user.role === 'EDITOR' ? 'VIEWER' : 'EDITOR' }
        : { isActive: !user.isActive }
    wait(true)
    fail('')
    try {
      const updated = await request<Account>(
        'admin/users/' + user.id + '/' + field,
        data,
        'PATCH',
      )
      setUsers((old) => old.map((u) => (u.id === updated.id ? updated : u)))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="card management">
      <h2>
        {path === '/setup'
          ? 'Admin settings'
          : path === '/users'
            ? 'User Management'
            : 'Audit Logs'}
      </h2>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {busy && <p role="status">Working…</p>}
      {path === '/setup' ? (
        <>
          <nav className="flex gap-5 text-blue-700 my-5">
            <Link to="/users">User Management</Link>
            <Link to="/audit-logs">Audit Logs</Link>
          </nav>
          <form
            className="max-w-md"
            onSubmit={async (e) => {
              e.preventDefault()
              const values = Object.fromEntries(new FormData(e.currentTarget))
              wait(true)
              fail('')
              try {
                await request('auth/change-password', values)
                window.location.replace('/')
              } catch (e) {
                fail((e as Error).message)
              } finally {
                wait(false)
              }
            }}
          >
            <h3>Change password</h3>
            <p>
              Use 8–72 bytes. Changing your password signs you out on every
              device.
            </p>
            <label>
              Current password
              <input
                required
                type="password"
                name="currentPassword"
                autoComplete="current-password"
              />
            </label>
            <label>
              New password
              <input
                required
                minLength={8}
                maxLength={72}
                type="password"
                name="newPassword"
                autoComplete="new-password"
              />
            </label>
            <button className="primary" disabled={busy}>
              Change password
            </button>
          </form>
          <PermissionSettings />
          <section className="mt-8 pt-5 border-t border-slate-200">
            <h3>Demo records</h3>
            <p>
              Add up to 25 leads, 10 accounts, 20 contacts, 12 opportunities and
              3 linked Demo Engagements. Existing records are preserved.
            </p>
            <Demo />
          </section>
        </>
      ) : path === '/users' ? (
        <>
          <p>Changing access signs the user out of all sessions.</p>
          {users.map((u) => (
            <article
              key={u.id}
              className="flex flex-wrap items-center gap-4 py-5 border-t border-slate-200 mt-3"
            >
              <div className="mr-auto">
                <h3>{u.name}</h3>
                <p>{u.email}</p>
                <small>
                  {u.role} · {u.authenticationType} ·{' '}
                  {u.isActive ? 'Active' : 'Inactive'}
                </small>
              </div>
              {u.role !== 'ADMIN' && (
                <>
                  <button
                    className="text-blue-700"
                    disabled={busy}
                    onClick={() => change(u, 'role')}
                  >
                    Make {u.role === 'EDITOR' ? 'Viewer' : 'Editor'}
                  </button>
                  <button
                    className="text-blue-700"
                    disabled={busy}
                    onClick={() => change(u, 'status')}
                  >
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </>
              )}
            </article>
          ))}
        </>
      ) : (
        <>
          <p>Most recent 200 events · Local time</p>
          {events.map((e) => (
            <article key={e.id} className="py-4 border-t border-slate-200 mt-3">
              <small>
                {new Date(e.timestamp).toLocaleString()} · {e.action}
              </small>
              <h3>
                {e.changeSummary}
                {e.recordName ? ' · ' + e.recordName : ''}
              </h3>
              <p>
                {e.userNameSnapshot || 'Unknown account'} {e.userEmailSnapshot}{' '}
                {e.roleSnapshot}
              </p>
              <small>Request {e.requestId}</small>
            </article>
          ))}
        </>
      )}
    </section>
  )
}
