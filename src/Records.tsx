import { StandardFields, related, value } from './RecordDetails'
import { Assigned } from './PageRenderer'
import { useLayout, type Applied } from './LayoutGrid'
import { useVisit } from './WorkspaceFeed'
import { useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { Related, RelationFilter } from './Related'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpDown, Plus } from 'lucide-react'
import { request } from './api'
import { fields, label, optionsFor, singular, type Module } from './crmFields'
import {
  display,
  useData,
  type Item,
  type Person,
  type Page,
} from './recordData'
import { RecordForm } from './RecordForm'
import type { Profile } from './Login'
import './records.css'

export function Demo({ refresh }: { refresh?: () => void }) {
  const [busy, wait] = useState(false),
    [message, show] = useState('')
  return (
    <div className="mt-4">
      <button
        className="crm-btn"
        disabled={busy}
        onClick={async () => {
          wait(true)
          try {
            const counts = await request<Record<string, number>>('demo', {
              includeCustom: true,
            })
            const added = Object.values(counts).reduce((a, b) => a + b, 0)
            show(
              added
                ? 'Added ' + added + ' fictional records.'
                : 'Demo data is already loaded.',
            )
            if (added) {
              refresh?.()
              window.dispatchEvent(new Event('catalogchanged'))
            }
          } catch (e) {
            show((e as Error).message)
          } finally {
            wait(false)
          }
        }}
      >
        {busy ? 'Loading…' : 'Load demo data'}
      </button>
      <p role="status">{message}</p>
    </div>
  )
}
const columns = {
  leads: ['company', 'email', 'status', 'rating'],
  accounts: ['industry', 'type', 'phone'],
  contacts: ['accountId', 'email', 'phone'],
  opportunities: [
    'accountId',
    'stage',
    'amount',
    'probability',
    'expectedRevenue',
    'closeDate',
  ],
}
function Detail({
  sections,
  m,
  row: r,
  write,
  create,
  admin,
}: {
  sections: Applied
  m: Module
  row: Item
  create: boolean
  write: boolean
  admin: boolean
}) {
  return (
    <div className="grid xl:grid-cols-[2fr_1fr] gap-4 mt-5">
      <StandardFields m={m} row={r} sections={sections} />
      <div className="space-y-4">
        <Related
          target={m}
          parent={{ id: r.id, name: display(r) }}
          write={write}
          create={create}
          admin={admin}
        />
        {r.convertedAccount && (
          <section className="card space-y-3">
            <h3>Converted records</h3>
            <div>Account · {related('accounts', r.convertedAccount)}</div>
            <div>Contact · {related('contacts', r.convertedContact)}</div>
            {r.convertedOpportunity && (
              <div>
                Opportunity · {related('opportunities', r.convertedOpportunity)}
              </div>
            )}
          </section>
        )}
        <section className="card">
          <h3>Related activity</h3>
          <p>Activity tracking is planned for a later phase.</p>
        </section>
      </div>
    </div>
  )
}
export function Records({ m, user }: { m: Module; user: Profile }) {
  const [params, set] = useSearchParams()
  const id = params.get('id')
  const clean = new URLSearchParams(params)
  clean.delete('new')
  const [revision, refresh] = useState(0),
    [action, open] = useState(
      params.has('new') && user.permissions.includes('records.create')
        ? 'New'
        : '',
    ),
    [notice, show] = useState('')
  const admin = user.role === 'ADMIN',
    write = user.permissions.includes('records.update'),
    create = user.permissions.includes('records.create')
  const people = useData<Person[]>('owners')
  const list = useData<Page>(id ? '' : m + '?' + clean, revision)
  const detail = useData<Item>(id ? m + '/' + id : '', revision)
  const row = detail.data,
    page = Number(params.get('page') || 1),
    size = Number(params.get('pageSize') || 10)
  useVisit(m, row?.id)
  const intent = useLocation().state?.intent
  useEffect(() => {
    if (row && intent) {
      if (
        (intent === 'Edit' && write && row.status !== 'Converted') ||
        (intent === 'Delete' && admin)
      )
        open(intent)
      set(clean, { replace: true, state: null })
    }
  }, [row, intent])
  const layout = useLayout(m, revision)
  if (layout.error) return <p role="alert">{layout.error}</p>
  if (!layout.data) return <p>Loading layout…</p>
  const sections = layout.data.sections
  const error = people.error || list.error || detail.error
  const name = label(m),
    cols = columns[m],
    heading = singular[m]
  function change(k: string, v: string) {
    const p = new URLSearchParams(clean)
    if (k !== 'page' && k !== 'id') p.delete('page')
    if (k === 'sort')
      p.set(
        'order',
        params.get('sort') === v && params.get('order') === 'asc'
          ? 'desc'
          : 'asc',
      )
    if (v) p.set(k, v)
    else p.delete(k)
    set(p, { replace: k === 'q' })
    show('')
  }
  const sort = (k: string, title: string) => (
    <button onClick={() => change('sort', k)}>
      {title}
      {params.get('sort') === k ? (
        params.get('order') === 'asc' ? (
          ' ↑'
        ) : (
          ' ↓'
        )
      ) : (
        <ArrowUpDown />
      )}
    </button>
  )
  return (
    <section className="crm">
      {id && (
        <button
          className="flex gap-2 items-center mb-4 text-blue-700"
          onClick={() => change('id', '')}
        >
          <ArrowLeft />
          {name}
        </button>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto">{row ? display(row) : name}</h2>
        {row?.demoData === true && <small className="badge">Demo</small>}
        {!id && create && (
          <button className="crm-btn" onClick={() => open('New')}>
            <Plus />
            New {heading}
          </button>
        )}
        {row && (
          <>
            {write && create && row.status === 'Qualified' && (
              <button className="crm-btn" onClick={() => open('Convert')}>
                Convert
              </button>
            )}
            {write && row.status !== 'Converted' && (
              <button className="crm-btn" onClick={() => open('Edit')}>
                Edit
              </button>
            )}
            {admin && (
              <button className="crm-btn danger" onClick={() => open('Delete')}>
                Delete
              </button>
            )}
          </>
        )}
      </div>
      {notice && (
        <p className="mt-4 text-emerald-800" role="status">
          {notice}
        </p>
      )}
      <Assigned target={m} record={id} revision={revision}>
        {!id && (
          <div className="controls my-5">
            <input
              aria-label={'Search ' + name}
              placeholder={'Search ' + m + '…'}
              value={params.get('q') || ''}
              onChange={(e) => change('q', e.target.value)}
            />
            {fields[m]
              .filter((k) => optionsFor(m, k))
              .map((k) => (
                <select
                  key={k}
                  aria-label={label(k)}
                  value={params.get(k) || ''}
                  onChange={(e) => change(k, e.target.value)}
                >
                  <option value="">{label(k)} · All</option>
                  {optionsFor(m, k).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ))}
            <select
              aria-label="Owner"
              value={params.get('ownerId') || ''}
              onChange={(e) => change('ownerId', e.target.value)}
            >
              <option value="">All owners</option>
              {people.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              className="text-blue-700"
              onClick={() => {
                set({})
                show('')
              }}
            >
              Reset
            </button>
          </div>
        )}
        {!id && (
          <RelationFilter
            items={fields[m]
              .filter((k) => k.endsWith('Id'))
              .map((k) => ({
                id: k,
                label: label(k),
                target: k === 'accountId' ? 'accounts' : 'contacts',
              }))}
            params={clean}
            apply={set}
          />
        )}
        {error ? (
          <p role="alert">
            {error} <button onClick={() => location.reload()}>Retry</button>
          </p>
        ) : row ? (
          <Detail
            sections={sections}
            create={create}
            m={m}
            row={row}
            write={write}
            admin={admin}
          />
        ) : list.data ? (
          <div className="card !p-0 overflow-hidden">
            {list.data.items.length ? (
              <div className="overflow-auto">
                <table>
                  <thead>
                    <tr>
                      <th>
                        {sort(
                          fields[m].includes('name') ? 'name' : 'lastName',
                          heading + ' name',
                        )}
                      </th>
                      {cols.map((k) => (
                        <th key={k}>
                          {k === 'accountId' ? 'Account' : sort(k, label(k))}
                        </th>
                      ))}
                      <th>Owner</th>
                      <th>{sort('updatedAt', 'Modified')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.items.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <button
                            className="font-semibold text-blue-700"
                            onClick={() => change('id', r.id)}
                          >
                            {display(r)}
                          </button>
                          {r.demoData === true && (
                            <small className="block">Demo</small>
                          )}
                        </td>
                        {[...cols, 'owner', 'updatedAt'].map((k) => (
                          <td key={k}>{value(r, k)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center">
                <h3>No {m} found</h3>
                <p>
                  {params.size
                    ? 'Clear filters or return to the first page.'
                    : create
                      ? 'Create your first record to get started.'
                      : 'Records will appear here when added.'}
                </p>
                {admin && !params.size && (
                  <Demo refresh={() => refresh(revision + 1)} />
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-4 items-center p-4">
              <small className="mr-auto">
                {list.data.total} records · Page {page} of{' '}
                {Math.max(1, Math.ceil(list.data.total / size))}
              </small>
              <select
                aria-label="Rows per page"
                value={size}
                onChange={(e) => change('pageSize', e.target.value)}
              >
                {[10, 25, 50, 100].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
              <button
                disabled={page <= 1}
                onClick={() => change('page', String(page - 1))}
              >
                Previous
              </button>
              <button
                disabled={page * size >= list.data.total}
                onClick={() => change('page', String(page + 1))}
              >
                Next
              </button>
            </div>
          </div>
        ) : (
          <p role="status">Loading records…</p>
        )}
      </Assigned>
      {action && (
        <RecordForm
          sections={sections}
          m={m}
          row={row}
          owners={admin ? people.data || [] : []}
          action={action}
          close={() => {
            open('')
            if (params.has('new')) set(clean, { replace: true })
          }}
          done={(key, msg) => {
            open('')
            refresh(revision + 1)
            if (key) change('id', key)
            else set({})
            show(msg)
          }}
        />
      )}
    </section>
  )
}
