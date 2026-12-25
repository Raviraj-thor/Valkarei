import { CustomFields, customDisplay as display } from './RecordDetails'
import { Assigned } from './PageRenderer'
import { arranged, useLayout } from './LayoutGrid'
import { useVisit } from './WorkspaceFeed'
import { Picker, Related, RelationFilter } from './Related'

import { useLocation } from 'react-router-dom'
import { useState, useEffect, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useData } from './recordData'
import { Modal } from './UI'
import { request } from './api'
import {
  choice,
  type Definition,
  type CustomRow,
  type Values,
} from './customTypes'
import { CustomInput, readValue } from './CustomInput'

export function CustomRecords({
  objectId,
  role,
  permissions,
}: {
  objectId: string
  permissions: string[]
  role: string
}) {
  const url = 'custom/' + objectId
  const [params, set] = useSearchParams()
  const id = params.get('id')
  const prefill = useLocation().state
  const clean = new URLSearchParams(params)
  clean.delete('new')
  const [version, bump] = useState(0)
  const [mode, open] = useState(
      !id && params.has('new') && permissions.includes('records.create')
        ? 'New'
        : '',
    ),
    [notice, show] = useState(''),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const meta = useData<Definition>(url, version)
  const list = useData<{ items: CustomRow[]; total: number }>(
    id ? '' : url + '/records?' + clean,
    version,
  )
  const detail = useData<CustomRow>(id ? url + '/records/' + id : '', version)
  const obj = meta.data,
    row = detail.data,
    data = list.data
  const layout = useLayout(objectId, version)
  const problem = layout.error || meta.error || list.error || detail.error
  const page = Number(params.get('page') || 1)
  useVisit(objectId, row?.id)
  const write = permissions.includes('records.update'),
    create = permissions.includes('records.create')
  useEffect(() => {
    if (row && prefill?.intent) {
      if (
        (prefill.intent === 'Edit' && write) ||
        (prefill.intent === 'Delete' && role === 'ADMIN')
      )
        open(prefill.intent)
      set(clean, { replace: true, state: null })
    }
  }, [row, prefill])
  function change(key: string, value: string) {
    const copy = new URLSearchParams(clean)
    if (key !== 'id' && key !== 'page') copy.delete('page')
    if (key === 'sort')
      copy.set(
        'order',
        copy.get('sort') === value && copy.get('order') === 'asc'
          ? 'desc'
          : 'asc',
      )
    if (key === 'filter') {
      const [field, filter] = JSON.parse(value || '["",""]')
      if (field) copy.set('field', field)
      else copy.delete('field')
      value = filter
    }
    if (value) copy.set(key, value)
    else copy.delete(key)
    set(copy, { replace: key === 'q' })
    show('')
  }
  if (problem)
    return (
      <section className="card">
        <p role="alert">{problem}</p>
        <button
          onClick={() => {
            set({})
            bump((v) => v + 1)
          }}
        >
          Reload list
        </button>
      </section>
    )
  if (!obj || !layout.data) return <p>Loading fields…</p>
  const filters = obj.fields.filter(
    (f) => choice(f.kind) || f.kind === 'Checkbox',
  )
  function cancel() {
    open('')
    if (params.has('new')) set(clean, { replace: true, state: null })
  }
  const deleting = mode === 'Delete'
  const fields = [...obj.fields].sort(
    (a, b) => Number(b.key === 'name') - Number(a.key === 'name'),
  )
  const sections = layout.data.sections,
    layoutKeys = [
      ...fields.map((f) => f.key),
      ...obj.relationships.map((r) => 'link:' + r.key),
    ]
  const writable = (key: string) =>
    !sections ||
    sections.some((s) =>
      s.fields.some((f) => f.key === key && !f.readOnly && f.visible),
    )
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    wait(true)
    fail('')
    const form = new FormData(e.currentTarget)
    try {
      const values: Values = {}
      if (!deleting)
        for (const f of fields)
          if (f.kind !== 'Auto Number' && writable(f.key))
            values[f.key] = readValue(form, 'value_' + f.key, f.kind)
      const saved = await request<CustomRow>(
        url + '/records' + (id ? '/' + id : ''),
        deleting
          ? undefined
          : {
              values,
              links: Object.fromEntries(
                obj!.relationships
                  .filter(
                    (r) =>
                      writable('link:' + r.key) ||
                      (!id && prefill?.relation === r.id),
                  )
                  .map((r) => [
                    r.key,
                    writable('link:' + r.key)
                      ? form.get('link_' + r.key) || null
                      : prefill.parent.id,
                  ]),
              ),
            },
        deleting ? 'DELETE' : id ? 'PUT' : 'POST',
      )
      if (deleting) set({})
      else change('id', saved.id)
      bump((v) => v + 1)
      open('')
      show(deleting ? 'Record deleted.' : 'Record saved.')
    } catch (err) {
      fail((err as Error).message)
    } finally {
      wait(false)
    }
  }
  function start(action: string) {
    fail('')
    open(action)
  }
  return (
    <section className="crm objects">
      {id && (
        <button className="text-blue-700 mb-4" onClick={() => change('id', '')}>
          ← {obj.plural}
        </button>
      )}
      <div className="bar">
        <h2>{row ? String(row.values.name) : obj.plural}</h2>
        {create && !id && (
          <button className="crm-btn" onClick={() => start('New')}>
            <Plus />
            New {obj.label}
          </button>
        )}
        {row && write && (
          <button className="crm-btn" onClick={() => start('Edit')}>
            Edit
          </button>
        )}
        {row && role === 'ADMIN' && (
          <button className="crm-btn danger" onClick={() => start('Delete')}>
            Delete
          </button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      <Assigned target={objectId} record={id} revision={version}>
        {!id && (
          <div className="controls my-5">
            {obj.searchable && fields.some((f) => f.searchable) && (
              <input
                aria-label="Search records"
                placeholder={'Search ' + obj.plural + '…'}
                value={params.get('q') || ''}
                onChange={(e) => change('q', e.target.value)}
              />
            )}
            {filters.length > 0 && (
              <select
                aria-label="Filter records"
                value={
                  params.has('field')
                    ? JSON.stringify([
                        params.get('field'),
                        params.get('filter'),
                      ])
                    : ''
                }
                onChange={(e) => change('filter', e.target.value)}
              >
                <option value="">All records</option>
                {filters.map((f) => (
                  <optgroup key={f.key} label={f.label}>
                    {(f.kind === 'Checkbox'
                      ? ['true', 'false']
                      : f.options
                    ).map((v) => (
                      <option key={v} value={JSON.stringify([f.key, v])}>
                        {f.label} · {v}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            )}
            <button className="text-blue-700" onClick={() => set({})}>
              Reset
            </button>
          </div>
        )}
        {!id && (
          <RelationFilter
            items={obj.relationships}
            params={clean}
            apply={set}
          />
        )}
        {row ? (
          <>
            <CustomFields obj={obj} row={row} sections={sections} />
            <div className="grid gap-4 lg:grid-cols-2 mt-5">
              <Related
                target={objectId}
                parent={{ id: row.id, name: String(row.values.name) }}
                write={write}
                create={create}
                admin={role === 'ADMIN'}
              />
            </div>
          </>
        ) : data ? (
          <div className="card !p-0 overflow-hidden">
            {!data.items.length ? (
              <p className="p-8 text-center">
                {params.size
                  ? 'No matching records. Try resetting filters.'
                  : create
                    ? 'No records yet. Create your first ' + obj.label + '.'
                    : 'No records yet.'}
              </p>
            ) : (
              <div className="overflow-auto">
                <table>
                  <thead>
                    <tr>
                      {[...fields, { key: 'updatedAt', label: 'Modified' }].map(
                        (f) => (
                          <th key={f.key}>
                            <button onClick={() => change('sort', f.key)}>
                              {f.label}{' '}
                              {(params.get('sort') || 'updatedAt') === f.key
                                ? params.get('order') === 'asc'
                                  ? '↑'
                                  : '↓'
                                : '↕'}
                            </button>
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((r) => (
                      <tr key={r.id}>
                        {fields.map((f) => (
                          <td key={f.key}>
                            {f.key === 'name' ? (
                              <button
                                className="font-semibold text-blue-700"
                                onClick={() => change('id', r.id)}
                              >
                                {display(r, f)}
                              </button>
                            ) : (
                              display(r, f)
                            )}
                          </td>
                        ))}
                        <td>{new Date(r.updatedAt).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-wrap gap-4 p-4">
              <small className="mr-auto">
                {data.total} records · Page {page} of{' '}
                {Math.max(1, Math.ceil(data.total / 10))}
              </small>
              <button
                disabled={page <= 1}
                onClick={() => change('page', String(page - 1))}
              >
                Previous
              </button>
              <button
                disabled={page * 10 >= data.total}
                onClick={() => change('page', String(page + 1))}
              >
                Next
              </button>
            </div>
          </div>
        ) : (
          <p>Loading records…</p>
        )}
      </Assigned>
      {mode && (
        <Modal
          title={mode + ' ' + obj.label}
          close={() => {
            if (!busy) cancel()
          }}
        >
          <form className="crm-form" onSubmit={submit}>
            {deleting ? (
              <p>
                Delete {String(row?.values.name)}? Protected links block
                deletion. Optional Set Null links will be cleared. This cannot
                be undone.
              </p>
            ) : (
              arranged(sections, layoutKeys, (key, p) => {
                const f = fields.find((x) => x.key === key),
                  r = obj.relationships.find((x) => 'link:' + x.key === key)
                const required = !!(p?.required || f?.required || r?.required)
                const control = f ? (
                  <label
                    key={key}
                    className={f.kind.endsWith('Area') ? 'col-span-full' : ''}
                  >
                    {p?.label || f.label}
                    {required && f.kind !== 'Auto Number' ? ' *' : ''}
                    <CustomInput
                      name={'value_' + key}
                      kind={f.kind}
                      options={f.options}
                      required={required}
                      initial={row ? row.values[key] : f.defaultValue}
                    />
                    {f.help && <small>{f.help}</small>}
                  </label>
                ) : r ? (
                  <Picker
                    key={key}
                    target={r.target}
                    name={'link_' + r.key}
                    caption={p?.label || r.label}
                    required={required}
                    initial={
                      row
                        ? row.links[r.key]
                        : prefill?.relation === r.id
                          ? prefill.parent
                          : undefined
                    }
                  />
                ) : null
                return p?.readOnly ? (
                  <fieldset disabled>
                    <small>Read-only</small>
                    {control}
                  </fieldset>
                ) : (
                  control
                )
              })
            )}
            <footer>
              {error && <p role="alert">{error}</p>}
              <div className="flex gap-4 justify-end">
                <button type="button" disabled={busy} onClick={cancel}>
                  Cancel
                </button>
                <button
                  className={deleting ? 'crm-btn danger' : 'crm-btn'}
                  disabled={busy}
                >
                  {busy ? 'Working…' : deleting ? 'Confirm delete' : 'Save'}
                </button>
              </div>
            </footer>
          </form>
        </Modal>
      )}
    </section>
  )
}
