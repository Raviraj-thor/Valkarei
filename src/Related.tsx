import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useData, display, type Item } from './recordData'
import {
  collection,
  native,
  route,
  type Reference,
  type Relation,
} from './relations'
import { label } from './crmFields'
import type { CustomRow } from './customTypes'
import './related.css'
type Page = { items: (Item | CustomRow)[]; total: number }
const title = (r: Item | CustomRow) =>
  r.values ? String((r as CustomRow).values.name) : display(r as Item)
export function Picker({
  target,
  caption,
  name,
  required = false,
  initial,
  onPick,
}: {
  target: string
  caption: string
  name?: string
  required?: boolean
  initial?: Reference
  onPick?: (id: string) => void
}) {
  const [q, search] = useState(''),
    [page, move] = useState(1),
    [selected, choose] = useState(initial)
  const selectedRow = useData<Item | CustomRow>(
    selected?.id && !selected.name
      ? collection(target) + '/' + selected.id
      : '',
  )
  const meta = useData<{ searchable: boolean }>(
    native(target) ? '' : 'custom/' + target,
  )
  const { data, error } = useData<Page>(
    collection(target) +
      '?pageSize=10&page=' +
      page +
      '&q=' +
      encodeURIComponent(q),
  )
  return (
    <div className="picker">
      <label>
        {caption}
        {required ? ' *' : ''}
        {meta.data?.searchable !== false && (
          <input
            type="search"
            placeholder={'Search ' + caption}
            value={q}
            onChange={(e) => {
              move(1)
              search(e.target.value)
            }}
          />
        )}
      </label>
      <select
        name={name}
        aria-label={'Select ' + caption}
        required={required}
        value={selected?.id || ''}
        onChange={(e) => {
          const row = data?.items.find((r) => r.id === e.target.value)
          choose(row ? { id: row.id, name: title(row) } : undefined)
          onPick?.(e.target.value)
        }}
      >
        <option value="">{required ? 'Choose a record' : 'None'}</option>
        {selected && !data?.items.some((r) => r.id === selected.id) && (
          <option value={selected.id}>
            {selected.name ||
              (selectedRow.data
                ? title(selectedRow.data)
                : 'Loading selection…')}
          </option>
        )}
        {data?.items.map((r) => (
          <option key={r.id} value={r.id}>
            {title(r)} · {r.id.slice(-6)}
          </option>
        ))}
      </select>
      <small>
        {error ||
          meta.error ||
          (!data
            ? 'Loading…'
            : !data.total
              ? 'No matching records.'
              : data.total + ' matches')}
      </small>
      {data && data.total > 10 && (
        <div className="flex justify-between">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => move(page - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page * 10 >= data.total}
            onClick={() => move(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}
export function RelationFilter({
  items,
  params,
  apply,
}: {
  items: Pick<Relation, 'id' | 'label' | 'target'>[]
  params: URLSearchParams
  apply: (v: URLSearchParams) => void
}) {
  const [active, select] = useState('')
  if (!items.length) return null
  const standard = items.some((i) => i.id.endsWith('Id'))
  const current = standard
    ? items.find((i) => params.has(i.id))
    : items.find((i) => params.get('relation') === i.id)
  const target = items.find((i) => i.id === active) || current
  function filter(id: string, key: string) {
    const p = new URLSearchParams(params)
    p.delete('page')
    p.delete('relation')
    p.delete('related')
    if (standard) items.forEach((i) => p.delete(i.id))
    if (key) {
      if (standard) p.set(id, key)
      else {
        p.set('relation', id)
        p.set('related', key)
      }
    }
    apply(p)
  }
  const value = current && params.get(standard ? current.id : 'related')
  return (
    <div className="flex gap-3 flex-wrap items-center mb-4">
      <select
        aria-label="Filter by relationship"
        value={target?.id || ''}
        onChange={(e) => {
          select(e.target.value)
          filter('', '')
        }}
      >
        <option value="">All relationships</option>
        {items.map((i) => (
          <option key={i.id} value={i.id}>
            {i.label}
          </option>
        ))}
      </select>
      {target && (
        <Picker
          key={target.id + (value || '')}
          caption={target.label}
          target={target.target}
          initial={value ? { id: value, name: '' } : undefined}
          onPick={(key) => filter(target.id, key)}
        />
      )}
    </div>
  )
}
type Group = {
  id: string
  label: string
  sourceId: string
  plural: string
  searchable: boolean
}
function RelatedList({
  group,
  parent,
  write,
  create,
  admin,
}: {
  group: Group
  parent: Reference
  create: boolean
  write: boolean
  admin: boolean
}) {
  const [q, search] = useState(''),
    [page, move] = useState(1)
  const { sourceId, id, plural } = group
  const query = native(sourceId)
    ? id + '=' + parent.id
    : 'relation=' + id + '&related=' + parent.id
  const { data, error } = useData<Page>(
    collection(sourceId) +
      '?' +
      query +
      '&pageSize=5&page=' +
      page +
      '&q=' +
      encodeURIComponent(q),
  )
  return (
    <section className="card related">
      <div className="flex justify-between items-center gap-2 flex-wrap">
        <h3>
          {plural} ({data?.total ?? '…'})
        </h3>
        {create && (
          <Link
            className="text-blue-700"
            state={{ parent, relation: id }}
            to={route(sourceId) + '?new=1'}
          >
            + Add related
          </Link>
        )}
      </div>
      <small>{group.label}</small>
      {group.searchable && (
        <input
          className="mt-3"
          aria-label={'Search related ' + plural}
          placeholder="Search related records"
          value={q}
          onChange={(e) => {
            move(1)
            search(e.target.value)
          }}
        />
      )}
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading…</p>
      ) : !data.total ? (
        <p>No related records yet.</p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                <th>Record</th>
                <th>Modified</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link
                      className="text-blue-700"
                      to={route(sourceId) + '?id=' + r.id}
                    >
                      {title(r)}
                    </Link>
                    {write && (
                      <div className="flex gap-3 mt-1 text-xs">
                        {(!('status' in r) || r.status !== 'Converted') && (
                          <Link
                            state={{ intent: 'Edit' }}
                            to={route(sourceId) + '?id=' + r.id}
                          >
                            Edit
                          </Link>
                        )}
                        {admin && (
                          <Link
                            className="text-red-700"
                            state={{ intent: 'Delete' }}
                            to={route(sourceId) + '?id=' + r.id}
                          >
                            Delete
                          </Link>
                        )}
                      </div>
                    )}
                  </td>
                  <td>{new Date(String(r.updatedAt)).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.total > 5 && (
            <div className="flex gap-3 justify-between mt-3">
              <button disabled={page === 1} onClick={() => move(page - 1)}>
                Previous
              </button>
              <small>Page {page}</small>
              <button
                disabled={page * 5 >= data.total}
                onClick={() => move(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
export function Related({
  target,
  parent,
  write,
  create,
  admin,
}: {
  target: string
  parent: Reference
  create: boolean
  write: boolean
  admin: boolean
}) {
  const { data, error } = useData<Group[]>(
    'relationships/' + target + '/' + parent.id + '/incoming',
  )
  const standard: Group[] = []
  if (target === 'accounts' || target === 'contacts') {
    for (const sourceId of target === 'accounts'
      ? ['contacts', 'opportunities']
      : ['opportunities'])
      standard.push({
        id: target === 'accounts' ? 'accountId' : 'primaryContactId',
        label: target === 'accounts' ? 'Account' : 'Primary Contact',
        sourceId,
        plural: label(sourceId),
        searchable: true,
      })
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {[...standard, ...(data || [])].map((group) => (
        <RelatedList
          key={parent.id + group.id + group.sourceId}
          group={group}
          parent={parent}
          write={write}
          create={create}
          admin={admin}
        />
      ))}
    </>
  )
}
