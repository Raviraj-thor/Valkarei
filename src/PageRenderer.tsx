import { Inbox } from './Flows'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useData, display, type Item } from './recordData'
import { type CustomRow, type Definition } from './customTypes'
import { collection, native, route } from './relations'
import { currency } from './crmFields'
import {
  type Live,
  type Blueprint,
  type Block,
  type Source,
  group,
  collectionTypes,
  chartTypes,
  blockTypes,
} from './builderModel'
import { StandardFields, CustomFields, value } from './RecordDetails'
import { useLayout } from './LayoutGrid'
import { WorkspaceFeed } from './WorkspaceFeed'
import './builder.css'

export const Published = createContext<Live[]>([])
export function Assigned({
  children,
  target,
  record,
  revision,
}: {
  children: ReactNode
  target: string
  record: string | null
  revision: number
}) {
  const entry = useContext(Published).find(
    (x) => x.slot === (record ? 'RECORD:' : 'LIST:') + target,
  )
  const [standard, toggle] = useState(false)
  if (!entry) return children
  return (
    <>
      <div className="ab-row my-3">
        <h3>{entry.page.name}</h3>
        <button className="text-blue-700" onClick={() => toggle(!standard)}>
          {standard ? 'Show assigned page' : 'Show standard view'}
        </button>
      </div>
      {standard ? (
        children
      ) : (
        <PageRenderer
          key={(record || 'list') + revision + JSON.stringify(entry.page)}
          page={entry.page}
          record={record || ''}
        />
      )}
    </>
  )
}
type Row = Item | CustomRow
type Rows = { items: Row[]; total: number; sum?: string | number }
function title(row: Row) {
  return 'values' in row &&
    row.values &&
    typeof row.values === 'object' &&
    'name' in row.values
    ? String(row.values.name)
    : display(row as Item)
}
function RecordPanel({
  b,
  target,
  id,
}: {
  b: Block
  target: string
  id: string
}) {
  const row = useData<Row>(collection(target) + '/' + id)
  const meta = useData<Definition>(native(target) ? '' : 'custom/' + target)
  const layout = useLayout(target)
  const error = row.error || meta.error || layout.error
  if (error) return <p role="alert">{error}</p>
  const r = row.data
  if (!r || !layout.data) return <p>Loading record…</p>
  if (b.type === 'Record Header' || b.type === 'Record Summary')
    return (
      <>
        <h2>{title(r)}</h2>
        <p>
          {r.owner.name} · Updated{' '}
          {new Date(String(r.updatedAt)).toLocaleString()}
        </p>
        {b.type === 'Record Summary' && (
          <p>
            Created {new Date(String(r.createdAt)).toLocaleDateString()}{' '}
            {target === 'opportunities' &&
              currency((r as Item).expectedRevenue)}
          </p>
        )}
      </>
    )
  return native(target) ? (
    <StandardFields
      sections={layout.data.sections}
      m={target}
      row={r as Item}
    />
  ) : meta.data ? (
    <CustomFields
      obj={meta.data}
      sections={layout.data.sections}
      row={r as CustomRow}
    />
  ) : (
    <p>Loading fields…</p>
  )
}
function Timeline({ target, id }: { target: string; id: string }) {
  const { data, error } = useData<
    { action: string; timestamp: string; id: string }[]
  >('builder/activity/' + target + '/' + id)
  return error ? (
    <p role="alert">{error}</p>
  ) : !data ? (
    <p>Loading activity…</p>
  ) : data.length ? (
    <ol>
      {data.map((e) => (
        <li className="py-2 border-b border-slate-100" key={e.id}>
          {e.action.replaceAll('_', ' ')} ·{' '}
          {new Date(e.timestamp).toLocaleString()}
        </li>
      ))}
    </ol>
  ) : (
    <p>No record changes yet.</p>
  )
}
function DataPanel({
  b,
  source,
  id,
  preview,
}: {
  b: Block
  source: Source
  id: string
  preview: boolean
}) {
  const [page, set] = useState(1),
    [q, search] = useState(b.query),
    [filter, apply] = useState(b.value),
    [selected, pick] = useState('')
  const key = source.id,
    standard = native(key)
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(b.limit),
    q,
    sort: b.sort,
    order: b.order,
  })
  if (b.aggregate !== 'count') params.set('aggregate', b.aggregate)
  const option = source.fields.find((f) => f.key === b.filter)
  if (b.filter && filter) {
    if (standard) params.set(b.filter, filter)
    else {
      params.set('field', b.filter)
      params.set('filter', filter)
    }
  }
  if (b.relation) {
    if (standard) params.set(b.relation, id)
    else {
      params.set('relation', b.relation)
      params.set('related', id)
    }
  }
  const { data, error } = useData<Rows>(collection(key) + '?' + params)
  const link = (r: Row) =>
    preview ? (
      <span>{title(r)}</span>
    ) : (
      <Link className="text-blue-700" to={route(key) + '?id=' + r.id}>
        {title(r)}
      </Link>
    )
  const cols = b.columns
    .map((k) => source.fields.find((f) => f.key === k))
    .filter((f) => !!f)
  const cell = (r: Row, k: string) => {
    if (standard) return value(r as Item, k)
    const v = (r as CustomRow).values[k]
    return Array.isArray(v) ? v.join(', ') : String(v ?? '—')
  }
  if (b.type === 'KPI Card' || b.type === 'Record Counter')
    return error ? (
      <p role="alert">{error}</p>
    ) : (
      <>
        <strong className="ab-metric">
          {data
            ? b.aggregate === 'count'
              ? data.total.toLocaleString()
              : currency(data.sum)
            : '…'}
        </strong>
        <p>
          {source.name}
          {b.value ? ' · ' + b.value : ''}
        </p>
      </>
    )
  return (
    <>
      <div className="ab-tools">
        {source.searchable && (
          <input
            type="search"
            aria-label={'Search ' + source.name}
            placeholder={'Search ' + source.name}
            maxLength={120}
            value={q}
            onChange={(e) => {
              set(1)
              search(e.target.value)
            }}
          />
        )}
        {option && (
          <select
            aria-label={'Filter ' + option.label}
            value={filter}
            onChange={(e) => {
              set(1)
              apply(e.target.value)
            }}
          >
            <option value="">All · {option.label}</option>
            {option.options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        )}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading records…</p>
      ) : (
        <>
          {!data.items.length ? (
            <p>No matching records.</p>
          ) : b.type === 'Record Selector' ? (
            <>
              <select
                aria-label="Choose record"
                value={selected}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">Select record</option>
                {data.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {title(r)}
                  </option>
                ))}
              </select>
              {data.items
                .filter((r) => r.id === selected)
                .map((r) => (
                  <div key={r.id}>{link(r)}</div>
                ))}
            </>
          ) : b.type === 'Record List' ? (
            data.items.map((r) => (
              <div key={r.id} className="ab-row py-2 border-b border-slate-100">
                {link(r)}
                <small>
                  {cols
                    .map((f) =>
                      String(
                        standard
                          ? ((r as Item)[f.key] ?? '—')
                          : ((r as CustomRow).values[f.key] ?? '—'),
                      ),
                    )
                    .join(' · ')}
                </small>
              </div>
            ))
          ) : (
            <div className="overflow-auto">
              <table>
                <thead>
                  <tr>
                    <th>Record</th>
                    {cols.map((f) => (
                      <th key={f.key}>{f.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((r) => (
                    <tr key={r.id}>
                      <td>{link(r)}</td>
                      {cols.map((f) => (
                        <td key={f.key}>{cell(r, f.key)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="ab-row mt-3">
            <small>
              {data.total} records · Page {page}
            </small>
            <div className="ab-tools">
              <button disabled={page === 1} onClick={() => set(page - 1)}>
                Previous
              </button>
              <button
                disabled={page * b.limit >= data.total}
                onClick={() => set(page + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </>
  )
}
const colors = [
  '#087f5b',
  '#3b87a0',
  '#7663d8',
  '#db8a22',
  '#d54d75',
  '#278ea5',
  '#607597',
]
function Dashboard({ b }: { b: Block }) {
  const { data, error } = useData<{
    open: string
    won: string
    weighted: string
    status: Record<string, number>
    stage: Record<string, number>
  }>('dashboard')
  if (error) return <p role="alert">{error}</p>
  if (!data) return <p>Loading metrics…</p>
  if (!chartTypes.includes(b.type) && b.type !== 'Lead Status Summary') {
    const metric =
      b.type === 'Pipeline Summary'
        ? 'open'
        : b.type === 'Opportunity Forecast'
          ? 'weighted'
          : b.metric
    return (
      <>
        <strong className="ab-metric">{currency(data[metric])}</strong>
        <p>
          {
            {
              open: 'Open pipeline',
              weighted: 'Weighted open revenue',
              won: 'Closed won',
            }[metric]
          }
        </p>
      </>
    )
  }
  const status = b.type === 'Lead Status Summary' || b.breakdown === 'status'
  const rows = Object.entries(status ? data.status : data.stage)
  const total = rows.reduce((n, [, v]) => n + v, 0),
    max = Math.max(...rows.map(([, v]) => v))
  if (!total) return <p>No matching records.</p>
  let end = 0
  const gradient = rows
    .map(([, v], i) => {
      const start = end
      end += (100 * v) / total
      return colors[i % 7] + ' ' + start + '% ' + end + '%'
    })
    .join(',')
  const points = rows.map(([, v], i) => [
    8 + (284 * i) / Math.max(1, rows.length - 1),
    112 - (102 * v) / max,
  ])
  return (
    <>
      <p>
        {total} {status ? 'leads by status' : 'opportunities by stage'}
      </p>
      {['Pie Chart', 'Donut Chart'].includes(b.type) && (
        <div
          className="ab-pie"
          style={{ background: 'conic-gradient(' + gradient + ')' }}
        >
          {b.type === 'Donut Chart' && <strong>{total}</strong>}
        </div>
      )}
      {b.type === 'Line Chart' && (
        <svg
          className="ab-line"
          viewBox="0 0 300 120"
          aria-label="Counts in legend order"
        >
          <polyline
            fill="none"
            stroke="#087f5b"
            strokeWidth="3"
            points={points.join(' ')}
          />
          {points.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="5" fill={colors[i % 7]} />
          ))}
        </svg>
      )}
      {rows.map(([k, v], i) => (
        <div key={k} className="mt-3">
          <div className="ab-row">
            <span>
              <i style={{ background: colors[i % 7] }} />
              {k}
            </span>
            <strong>{v}</strong>
          </div>
          {['Bar Chart', 'Lead Status Summary'].includes(b.type) && (
            <div
              className="ab-bar"
              style={{
                width: (v / max) * 100 + '%',
                background: colors[i % 7],
              }}
            />
          )}
        </div>
      ))}
    </>
  )
}
function Container({
  block,
  items,
  render,
}: {
  block: Block
  items: Block[]
  render: (b: Block) => ReactNode
}) {
  const [selected, choose] = useState('')
  const current = items.find((x) => x.id === selected) || items[0]
  if (!current) return <p>Empty section.</p>
  if (block.type === 'Tabs')
    return (
      <>
        <div className="ab-tools mb-3">
          {items.map((c) => (
            <button
              key={c.id}
              aria-pressed={c === current}
              onClick={() => choose(c.id)}
            >
              {c.title}
            </button>
          ))}
        </div>
        {render(current)}
      </>
    )
  if (block.type === 'Accordion')
    return (
      <>
        {items.map((c) => (
          <details key={c.id}>
            <summary>{c.title}</summary>
            {render(c)}
          </details>
        ))}
      </>
    )
  return (
    <div className="ab-grid" data-cols={columns(block.type)}>
      {items.map(render)}
    </div>
  )
}
export function columns(type: string) {
  return type === 'Three Columns' || type === 'Horizontal'
    ? 3
    : type === 'Two Columns'
      ? 2
      : 1
}
export function PageRenderer({
  page,
  record = '',
  preview = false,
}: {
  page: Blueprint
  record?: string
  preview?: boolean
}) {
  const catalog = useData<Source[]>('builder/sources')
  const sample = useData<Rows>(
    preview && page.kind === 'RECORD'
      ? collection(page.target) + '?pageSize=25'
      : '',
  )
  const [picked, pick] = useState('')
  const id = record || picked || sample.data?.items[0]?.id || ''
  function render(b: Block): ReactNode {
    const src = catalog.data?.find((o) => o.id === b.source)
    let body: ReactNode
    if (!blockTypes.includes(b.type)) body = <p>Unsupported component.</p>
    else if (group(b.type))
      body = (
        <Container
          block={b}
          items={page.blocks.filter((c) => c.parent === b.id)}
          render={render}
        />
      )
    else if (b.type === 'Text')
      body = <p className="whitespace-pre-wrap">{b.text}</p>
    else if (b.type === 'Flow Inbox') body = <Inbox readOnly />
    else if (b.type === 'Recent Records') body = <WorkspaceFeed />
    else if (b.relation && !id) body = <p>Select a parent record.</p>
    else if (collectionTypes.includes(b.type))
      body = src ? (
        <DataPanel b={b} source={src} id={id} preview={preview} />
      ) : (
        <p>
          {catalog.error ||
            (!catalog.data ? 'Loading sources…' : 'Source unavailable.')}
        </p>
      )
    else if (
      b.type === 'Activity Timeline' ||
      b.type.startsWith('Record ') ||
      b.type.endsWith('Information')
    )
      body = !id ? (
        <p>No record available.</p>
      ) : b.type === 'Activity Timeline' ? (
        <Timeline target={page.target} id={id} />
      ) : (
        <RecordPanel target={page.target} id={id} b={b} />
      )
    else body = <Dashboard b={b} />
    return (
      <section
        className={
          'ab-tile ab-' + b.tone + (b.type === 'Card' ? ' ab-raised' : '')
        }
        key={b.id}
        data-compact={b.compact}
        data-span={b.width}
        style={{ minHeight: b.height }}
      >
        <h3>{b.title}</h3>
        {body}
      </section>
    )
  }
  return (
    <div
      className="ab-output"
      onClickCapture={(e) => {
        if (preview && (e.target as HTMLElement).closest('a'))
          e.preventDefault()
      }}
    >
      {preview && page.kind === 'RECORD' && (
        <label>
          Record context
          <select value={id} onChange={(e) => pick(e.target.value)}>
            {sample.data?.items.map((r) => (
              <option key={r.id} value={r.id}>
                {title(r)}
              </option>
            ))}
          </select>
          {sample.error ||
            (!sample.data ? 'Loading…' : !id ? 'No records yet.' : '')}
        </label>
      )}
      <div className="ab-grid" data-cols="1" key={id}>
        {page.blocks.filter((b) => !b.parent).map(render)}
      </div>
    </div>
  )
}
