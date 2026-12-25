import { Relationships } from './Relationships'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Box, Database } from 'lucide-react'
import { useData } from './recordData'
import type { Definition, Field } from './customTypes'
import { ObjectEditor } from './ObjectEditor'
import { request } from './api'
import './objects.css'
export function ObjectManager({ refresh }: { refresh: () => void }) {
  const [params, set] = useSearchParams()
  const id = params.get('object')
  const [version, bump] = useState(0)
  const { data, error } = useData<Definition[]>('objects', version)
  const obj = data?.find((o) => o.id === id)
  const [query, search] = useState(''),
    [notice, show] = useState(''),
    [failure, fail] = useState('')
  const [mode, edit] = useState<'object' | 'field' | ''>(''),
    [field, select] = useState<Field>()
  const [pending, wait] = useState(false)
  function saved(key: string) {
    edit('')
    select(undefined)
    set({ object: key })
    bump((v) => v + 1)
    refresh()
    show('Configuration saved.')
    fail('')
  }
  async function toggle(o: Definition, f?: Field) {
    const target = f || o
    if (
      target.enabled &&
      !confirm('Disable ' + target.label + '? Stored values will be preserved.')
    )
      return
    wait(true)
    try {
      await request(
        'objects/' + o.id + (f ? '/fields/' + f.id : ''),
        { enabled: !target.enabled },
        'PATCH',
      )
      saved(o.id)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const filtered = data?.filter((o) =>
    [o.label, o.plural, o.key].some((v) =>
      v.toLowerCase().includes(query.toLowerCase()),
    ),
  )
  return (
    <section className="crm objects">
      {!id ? (
        <>
          <div className="bar">
            <h2>Object Manager</h2>
            <button className="crm-btn" onClick={() => edit('object')}>
              <Plus />
              New Custom Object
            </button>
          </div>
          <p>Browse standard objects and configure your own record types.</p>
          <div className="controls my-5">
            <input
              placeholder="Find an object by label or API name"
              aria-label="Find object"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
        </>
      ) : (
        <button
          className="text-blue-700 mb-4"
          onClick={() => {
            set({})
            show('')
            fail('')
          }}
        >
          ← Object Manager
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
      {failure && <p role="alert">{failure}</p>}
      {error ? (
        <p role="alert">
          {error} <button onClick={() => bump((v) => v + 1)}>Retry</button>
        </p>
      ) : !data ? (
        <p>Loading definitions…</p>
      ) : !id ? (
        <div className="card !p-0 overflow-auto">
          <table>
            <thead>
              <tr>
                {[
                  'Object',
                  'API name',
                  'Type',
                  'Records',
                  'Status',
                  'Last modified',
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered?.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link
                      className="flex gap-2 items-center text-blue-700 font-semibold"
                      to={'?object=' + o.id}
                    >
                      {o.standard ? <Database /> : <Box />}
                      {o.plural}
                    </Link>
                  </td>
                  <td>{o.key}</td>
                  <td>
                    <span className="badge">
                      {o.standard ? 'Standard' : 'Custom'}
                    </span>
                  </td>
                  <td>{o._count.records}</td>
                  <td>{o.enabled ? 'Enabled' : 'Disabled'}</td>
                  <td>
                    {o.updatedAt
                      ? new Date(o.updatedAt).toLocaleString()
                      : 'Built-in'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered?.length && <p className="p-6">No matching objects.</p>}
        </div>
      ) : !obj ? (
        <p>Object unavailable.</p>
      ) : (
        <>
          <section className="card mb-5">
            <div className="bar">
              <h2>{obj.plural}</h2>
              {!obj.standard && (
                <>
                  <button
                    className="text-blue-700"
                    onClick={() => edit('object')}
                  >
                    Edit object
                  </button>
                  <button
                    disabled={pending}
                    className="text-blue-700"
                    onClick={() => toggle(obj)}
                  >
                    {obj.enabled ? 'Disable' : 'Enable'} object
                  </button>
                </>
              )}
              {obj.enabled && (
                <Link
                  className="crm-btn"
                  to={obj.standard ? '/' + obj.key : '/custom/' + obj.id}
                >
                  View records
                </Link>
              )}
            </div>
            <p>{obj.description}</p>
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
              {Object.entries({
                'API name': obj.key,
                Label: obj.label,
                Records: obj._count.records,
                Type: obj.standard ? 'Standard' : 'Custom',
                ...(!obj.standard
                  ? {
                      Created: new Date(obj.createdAt!).toLocaleString(),
                      Modified: new Date(obj.updatedAt!).toLocaleString(),
                      Navigation: obj.navigation ? 'Shown' : 'Hidden',
                      Search: obj.searchable ? 'Allowed' : 'Off',
                      Reports: obj.reports ? 'Allowed' : 'Off',
                      Status: obj.enabled ? 'Enabled' : 'Disabled',
                    }
                  : {}),
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </section>
          <Relationships
            key={obj.id}
            obj={obj}
            all={data}
            refresh={() => saved(obj.id)}
          />
          <div className="bar mb-3">
            <h3>Fields ({obj.fields.length})</h3>
            {!obj.standard && (
              <button
                className="crm-btn"
                onClick={() => {
                  select(undefined)
                  edit('field')
                }}
              >
                <Plus />
                New Field
              </button>
            )}
          </div>
          <div className="card !p-0 overflow-auto">
            <table>
              <thead>
                <tr>
                  {[
                    'Label',
                    'API name',
                    'Type',
                    'Rules',
                    'Status',
                    'Actions',
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {obj.fields.map((f) => (
                  <tr key={f.id}>
                    <td>{f.label}</td>
                    <td>{f.key}</td>
                    <td>{f.kind}</td>
                    <td>
                      {[
                        f.required ? 'Required' : 'Optional',
                        f.unique ? 'Unique' : '',
                        f.searchable ? 'Searchable' : '',
                        !f.visible ? 'Hidden' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </td>
                    <td>{f.enabled ? 'Enabled' : 'Disabled'}</td>
                    <td>
                      {obj.standard || f.key === 'name' ? (
                        <small>Protected</small>
                      ) : (
                        <div className="flex gap-4 text-blue-700">
                          <button
                            onClick={() => {
                              select(f)
                              edit('field')
                            }}
                          >
                            Edit
                          </button>
                          <button
                            disabled={pending}
                            onClick={() => toggle(obj, f)}
                          >
                            {f.enabled ? 'Disable' : 'Enable'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {mode && (
        <ObjectEditor
          object={obj}
          editingField={mode === 'field'}
          field={field}
          close={() => {
            edit('')
            select(undefined)
          }}
          saved={saved}
        />
      )}
    </section>
  )
}
export function Directory() {
  const { data, error } = useData<Definition[]>('custom')
  return (
    <section className="objects">
      <h2>Custom Objects</h2>
      <p>Open an enabled record collection.</p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading…</p>
      ) : !data.length ? (
        <p className="card mt-5">No custom objects have been enabled.</p>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 mt-5">
          {data.map((o) => (
            <Link key={o.id} className="card" to={'/custom/' + o.id}>
              <Box className="text-blue-600 mb-3" />
              <h3>{o.plural}</h3>
              <p>{o.description}</p>
              <small>{o._count.records} records</small>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
