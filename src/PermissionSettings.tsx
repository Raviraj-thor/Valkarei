import { useState } from 'react'
import { useData } from './recordData'
import { request } from './api'
type Policy = { role: string; keys: string[] }
export function PermissionSettings() {
  const path = 'admin/permissions'
  const [version, refresh] = useState(0)
  const { data, error } = useData<Policy[]>(path, version)
  const [busy, wait] = useState(false),
    [message, show] = useState(''),
    [failure, fail] = useState('')
  const editor = data?.find((p) => p.role === 'EDITOR')
  return (
    <section className="mt-8 pt-5 border-t border-slate-200">
      <h3>Role permissions</h3>
      <p>
        Admin has full access. Viewer is read-only. Editors can always read
        records. Lead conversion requires both permissions below.
      </p>
      {(error || failure) && (
        <p className="text-red-700" role="alert">
          {error || failure}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {editor ? (
        <form
          className="max-w-md"
          onSubmit={async (e) => {
            e.preventDefault()
            const values = new FormData(e.currentTarget)
            if (!confirm('Apply these permissions to all Editors?')) return
            wait(true)
            fail('')
            show('')
            try {
              await request(
                path + '/EDITOR',
                { create: values.has('create'), update: values.has('update') },
                'PATCH',
              )
              show('Editor permissions saved.')
              refresh((v) => v + 1)
            } catch (e) {
              fail((e as Error).message)
            } finally {
              wait(false)
            }
          }}
        >
          {['create', 'update'].map((k) => (
            <label className="flex items-center gap-3" key={k}>
              <input
                style={{ width: 18, height: 18 }}
                type="checkbox"
                name={k}
                defaultChecked={editor.keys.includes('records.' + k)}
              />
              Editors can {k} records
            </label>
          ))}
          <button className="primary" disabled={busy}>
            Save permissions
          </button>
        </form>
      ) : (
        !error && <p>Loading permissions…</p>
      )}
    </section>
  )
}
