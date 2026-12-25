import { useEffect, useState } from 'react'
import {
  BarChart3,
  LayoutDashboard,
  GripVertical,
  Plus,
  Download,
} from 'lucide-react'
import { request } from './api'
import {
  charts,
  formats,
  metrics,
  audiences,
  categories,
  widgets,
  periods,
  newBoard,
  newPlan,
  type Plan,
  type Source,
  type Rule,
  type Result,
  type Report,
  type SavedBoard,
  type Board,
  type Widget,
} from './analyticsModel'
import { allowedOps } from './flowModel'
import { isNumeric } from './customTypes'
import { Grid, Plot, BoardView } from './ReportResults'
import './analytics.css'
type Catalog = {
  sources: Source[]
  reports: Report[]
  boards: SavedBoard[]
  role: string
  userId: string
  admin: boolean
  write: boolean
}
const api = <T,>(path = '', body?: object, method?: string) =>
  request<T>('analytics' + path, body, method)
const opts = (a: readonly string[]) =>
  a.map((v) => <option key={v}>{v}</option>)
function reorder<T>(a: T[], i: number, j: number) {
  const next = [...a]
  next.splice(j, 0, ...next.splice(i, 1))
  return next
}
function Filters({
  source,
  rules,
  change,
  widget = false,
}: {
  source: Source
  rules: Rule[]
  change: (a: Rule[]) => void
  widget?: boolean
}) {
  const [first] = source.fields
  return (
    <>
      {rules.map((r, i) => {
        const kind =
          source.fields.find((f) => f.key === r.field)?.kind ?? 'Text'
        const ops: string[] = [
          ...allowedOps(kind, false),
          ...(['Date', 'DateTime'].includes(kind) ? periods : []),
        ]
        const update = (v: Partial<Rule>) =>
          change(rules.map((x) => (x === r ? { ...x, ...v } : x)))
        return (
          <div key={i} className="ra-line">
            <select
              aria-label="Filter field"
              value={r.field}
              onChange={(e) =>
                update({ field: e.target.value, op: 'Equals', value: '' })
              }
            >
              {source.fields.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Operator"
              value={r.op}
              onChange={(e) => update({ op: e.target.value as Rule['op'] })}
            >
              {opts(ops)}
            </select>
            {r.op === 'Custom Range' ? (
              <>
                {[0, 1].map((j) => (
                  <input
                    key={j}
                    aria-label={j ? 'Through' : 'From'}
                    type="date"
                    value={r.value.split(',')[j] ?? ''}
                    onChange={(e) => {
                      const a = r.value.split(',')
                      a[j] = e.target.value
                      update({ value: a.join(',') })
                    }}
                  />
                ))}
              </>
            ) : (
              !r.op.includes('Empty') &&
              !periods.some((p) => p === r.op) && (
                <input
                  aria-label="Filter value"
                  placeholder={
                    r.op.includes('In') ? 'Comma separated' : 'Value'
                  }
                  value={r.value}
                  onChange={(e) => update({ value: e.target.value })}
                />
              )
            )}
            {!widget && (
              <label>
                Group
                <input
                  className="ra-short"
                  type="number"
                  min={1}
                  max={8}
                  value={r.group}
                  onChange={(e) => update({ group: +e.target.value })}
                />
              </label>
            )}
            <button
              aria-label="Remove filter"
              onClick={() => change(rules.filter((x) => x !== r))}
            >
              ×
            </button>
          </div>
        )
      })}
      <button
        disabled={!first || rules.length >= (widget ? 4 : 20)}
        onClick={() =>
          change([
            ...rules,
            { field: first.key, op: 'Equals', value: '', group: 1 },
          ])
        }
      >
        + Add filter
      </button>
    </>
  )
}
function Editor({
  catalog: c,
  p,
  set,
}: {
  catalog: Catalog
  p: Plan
  set: (p: Plan) => void
}) {
  const [q, search] = useState('')
  const source = c.sources.find((s) => s.id === p.target)
  const patch = (v: Partial<Plan>) => set({ ...p, ...v })
  const fields = source?.fields ?? []
  const options = fields.map((f) => (
    <option key={f.key} value={f.key}>
      {f.label}
    </option>
  ))
  return (
    <div className="ra-builder">
      <article>
        <h3>Data source</h3>
        <label>
          Primary object
          <select
            value={p.target}
            onChange={(e) => {
              const target = e.target.value
              patch({
                target,
                columns: c.sources
                  .find((o) => o.id === target)!
                  .fields.slice(0, 3)
                  .map((f) => f.key),
                rules: [],
                group: '',
                secondary: '',
                measure: '',
                metric: 'Count',
                sort: 'createdAt',
              })
            }}
          >
            {c.sources.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <input
          placeholder="Search fields"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <div className="ra-fields">
          {fields
            .filter((f) => f.label.toLowerCase().includes(q.toLowerCase()))
            .map((f) => (
              <button
                key={f.key}
                disabled={p.columns.includes(f.key)}
                onClick={() => patch({ columns: [...p.columns, f.key] })}
              >
                {p.columns.includes(f.key) ? '✓' : '+'} {f.label}
                <small>{f.kind}</small>
              </button>
            ))}
        </div>
      </article>
      <article>
        <h3>Columns · {p.columns.length}</h3>
        <div className="ra-line">
          {p.columns.map((k, i) => (
            <span className="ra-pill" key={k}>
              {fields.find((f) => f.key === k)?.label ?? k}
              <button
                disabled={!i}
                aria-label={'Move left ' + k}
                onClick={() => patch({ columns: reorder(p.columns, i, i - 1) })}
              >
                ‹
              </button>
              <button
                aria-label={'Remove ' + k}
                onClick={() =>
                  patch({ columns: p.columns.filter((x) => x !== k) })
                }
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <h3>Filters</h3>
        <select
          aria-label="Filter logic"
          value={p.mode}
          onChange={(e) => patch({ mode: e.target.value as Plan['mode'] })}
        >
          <option value="AND">AND within groups, OR between</option>
          <option value="OR">OR within groups, AND between</option>
        </select>
        {source && (
          <Filters
            source={source}
            rules={p.rules}
            change={(rules) => patch({ rules })}
          />
        )}
        <h3>Grouping & sort</h3>
        {(['group', 'secondary', 'sort'] as const).map((k, i) => (
          <label key={k}>
            {['Rows / X axis', 'Columns / series', 'Sort by'][i]}
            <select
              value={p[k]}
              onChange={(e) => patch({ [k]: e.target.value })}
            >
              <option value="">None</option>
              {options}
            </select>
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={p.descending}
            onChange={(e) => patch({ descending: e.target.checked })}
          />{' '}
          Descending
        </label>
        <small>
          Joined reports use related columns from one level of lookups. Date
          filters use UTC.
        </small>
      </article>
      <article>
        <h3>Properties</h3>
        <label>
          Report name
          <input
            value={p.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <label>
          Description
          <textarea
            value={p.description}
            onChange={(e) => patch({ description: e.target.value })}
          />
        </label>
        <label>
          Report type
          <select
            value={p.format}
            onChange={(e) =>
              patch({ format: e.target.value as Plan['format'] })
            }
          >
            {opts(formats)}
          </select>
        </label>
        {c.admin && (
          <label>
            Audience
            <select
              value={p.audience}
              onChange={(e) =>
                patch({ audience: e.target.value as Plan['audience'] })
              }
            >
              {opts(audiences)}
            </select>
          </label>
        )}
        <label>
          Metric / Y axis
          <select
            value={p.metric}
            onChange={(e) =>
              patch({ metric: e.target.value as Plan['metric'] })
            }
          >
            {opts(metrics)}
          </select>
        </label>
        {p.metric !== 'Count' && (
          <label>
            Numeric field
            <select
              value={p.measure}
              onChange={(e) => patch({ measure: e.target.value })}
            >
              <option value="">Choose</option>
              {fields
                .filter((f) => isNumeric(f.kind))
                .map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label>
          Chart type
          <select
            value={p.chart}
            onChange={(e) => patch({ chart: e.target.value as Plan['chart'] })}
          >
            {opts(['None', ...charts])}
          </select>
        </label>
        {p.chart !== 'None' && (
          <>
            <label>
              Chart title
              <input
                value={p.title}
                onChange={(e) => patch({ title: e.target.value })}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={p.legend}
                onChange={(e) => patch({ legend: e.target.checked })}
              />{' '}
              Legend
            </label>
          </>
        )}
      </article>
    </div>
  )
}
function Designer({
  catalog: c,
  b,
  set,
}: {
  catalog: Catalog
  b: Board
  set: (v: Board) => void
}) {
  const patch = (v: Partial<Board>) => set({ ...b, ...v })
  const list = c.reports.filter(
    (r) =>
      r.definition.audience === b.audience ||
      r.definition.audience === 'All' ||
      b.audience === 'ADMIN',
  )
  const change = (w: Widget, v: Partial<Widget>) =>
    patch({ widgets: b.widgets.map((x) => (x === w ? { ...w, ...v } : x)) })
  return (
    <>
      <article className="ra-line">
        <label>
          Dashboard name
          <input
            value={b.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <label>
          Category
          <select
            value={b.kind}
            onChange={(e) => patch({ kind: e.target.value as Board['kind'] })}
          >
            {opts(categories)}
          </select>
        </label>
        <label>
          Assign to
          <select
            value={b.audience}
            onChange={(e) =>
              patch({ audience: e.target.value as Board['audience'] })
            }
          >
            {opts(audiences.slice(0, 4))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={b.active}
            onChange={(e) =>
              patch({
                active: e.target.checked,
                default: b.default && e.target.checked,
              })
            }
          />{' '}
          Active
        </label>
        <label>
          <input
            type="checkbox"
            disabled={!b.active}
            checked={b.default}
            onChange={(e) => patch({ default: e.target.checked })}
          />{' '}
          Default for audience
        </label>
        <button
          disabled={!list.length || b.widgets.length >= 12}
          onClick={() =>
            patch({
              widgets: [
                ...b.widgets,
                {
                  type: 'KPI',
                  width: 1,
                  reportId: list[0].id,
                  title: list[0].definition.name,
                  filters: [],
                },
              ],
            })
          }
        >
          + Add widget
        </button>
        {!list.length && <p>Save a report shared with this audience first.</p>}
      </article>
      <div className="ra-grid">
        {b.widgets.map((w, i) => {
          const plan = list.find((r) => r.id === w.reportId)?.definition,
            source = c.sources.find((o) => o.id === plan?.target)
          return (
            <article
              key={i}
              style={{ gridColumn: 'span ' + w.width }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const v = e.dataTransfer.getData('application/widget')
                if (v && b.widgets[+v])
                  patch({ widgets: reorder(b.widgets, +v, i) })
              }}
            >
              <div className="ra-line">
                <span
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData('application/widget', String(i))
                  }
                >
                  <GripVertical />
                </span>
                <strong>Widget {i + 1}</strong>
                <button
                  disabled={!i}
                  onClick={() =>
                    patch({ widgets: reorder(b.widgets, i, i - 1) })
                  }
                >
                  Earlier
                </button>
                <button
                  onClick={() =>
                    patch({ widgets: b.widgets.filter((x) => x !== w) })
                  }
                >
                  Remove
                </button>
              </div>
              <label>
                Widget title
                <input
                  value={w.title}
                  onChange={(e) => change(w, { title: e.target.value })}
                />
              </label>
              <label>
                Widget type
                <select
                  value={w.type}
                  onChange={(e) =>
                    change(w, { type: e.target.value as Widget['type'] })
                  }
                >
                  {opts(widgets)}
                </select>
              </label>
              <label>
                Source report
                <select
                  value={w.reportId}
                  onChange={(e) =>
                    change(w, { reportId: e.target.value, filters: [] })
                  }
                >
                  <option value="">Choose report</option>
                  {list.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.definition.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Width
                <select
                  value={w.width}
                  onChange={(e) => change(w, { width: +e.target.value })}
                >
                  <option value="1">One column</option>
                  <option value="2">Two columns</option>
                  <option value="3">Full width</option>
                </select>
              </label>
              {source && (
                <Filters
                  source={source}
                  widget
                  rules={w.filters}
                  change={(filters) => change(w, { filters })}
                />
              )}
            </article>
          )
        })}
      </div>
    </>
  )
}
export function Analytics({ boards }: { boards: boolean }) {
  const [c, set] = useState<Catalog>(),
    [p, plan] = useState<Plan>(),
    [b, board] = useState<Board>(),
    [saved, select] = useState<Report | SavedBoard>(),
    [editing, edit] = useState(false),
    [result, show] = useState<Result>(),
    [results, render] = useState<Result[]>(),
    [page, move] = useState(1),
    [busy, wait] = useState(false),
    [error, alert] = useState(''),
    [time, stamp] = useState(''),
    [q, search] = useState(''),
    [target, object] = useState(''),
    [creator, author] = useState(''),
    [format, kind] = useState(''),
    [recent, viewed] = useState(false)
  const title = boards ? 'Dashboards' : 'Reports'
  async function work(fn: () => Promise<void>) {
    wait(true)
    alert('')
    try {
      await fn()
    } catch (e) {
      alert((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const reload = async () => {
    const data = await api<Catalog>()
    set(data)
    return data
  }
  const refresh = async (data: Board, id?: string) => {
    render(await api<Result[]>('/dashboard', id ? { id } : { board: data }))
    stamp(new Date().toLocaleTimeString())
  }
  useEffect(() => {
    void work(async () => {
      const data = await reload()
      if (boards) {
        const d =
          data.boards.find((x) => x.default && x.audience === data.role) ??
          data.boards.find((x) => x.default && x.audience === 'All')
        if (d) {
          board(clean(d))
          select(d)
          await refresh(d, d.id)
        }
      }
    })
  }, [boards])
  const reset = () => {
    plan(undefined)
    board(undefined)
    select(undefined)
    edit(false)
    show(undefined)
    render(undefined)
    alert('')
    stamp('')
  }
  function clean(x: SavedBoard): Board {
    const { name, kind, audience, active, widgets, default: def } = x
    return { name, kind, audience, active, widgets, default: def }
  }
  const run = async (n: number, id?: string) => {
    show(
      await api<Result>(
        id ? '/reports/' + id + '/run' : '/preview',
        id ? { page: n } : { definition: p, paging: { page: n } },
      ),
    )
    move(n)
    stamp(new Date().toLocaleTimeString())
  }
  const download = async () => {
    const response = await fetch(
      '/api/analytics/reports/' + saved!.id + '/csv',
      {
        method: 'POST',
        headers: { 'X-Valkarei': '1', 'Content-Type': 'application/json' },
        body: '{}',
      },
    )
    if (!response.ok) throw Error((await response.json()).error)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(await response.blob())
    link.download = 'report.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
  }
  const reports =
    c?.reports.filter(
      (r) =>
        r.definition.name.toLowerCase().includes(q.toLowerCase()) &&
        (!target || r.definition.target === target) &&
        (!creator || r.creator.id === creator) &&
        (!format || r.definition.format === format) &&
        (!recent || r.views.length),
    ) ?? []
  if (recent)
    reports.sort((a, b) =>
      b.views[0].viewedAt.localeCompare(a.views[0].viewedAt),
    )
  const list =
    c?.boards.filter((x) => x.name.toLowerCase().includes(q.toLowerCase())) ??
    []
  const items = boards ? list : reports
  return (
    <section className="ra">
      <div className="ra-head">
        <div className="ra-icon">
          {boards ? <LayoutDashboard /> : <BarChart3 />}
        </div>
        <div>
          <small>ANALYTICS</small>
          <h2>
            {p || b
              ? editing
                ? (saved ? 'Edit ' : 'New ') + (boards ? 'dashboard' : 'report')
                : (p?.name ?? b?.name)
              : title}
          </h2>
        </div>
        {p || b ? (
          <>
            <button
              disabled={busy}
              onClick={() => {
                reset()
                void work(async () => {
                  await reload()
                })
              }}
            >
              Back
            </button>
            {!editing && p && (
              <button disabled={busy} onClick={() => work(download)}>
                <Download size={15} /> Export CSV
              </button>
            )}
            <button
              disabled={busy}
              onClick={() =>
                work(() =>
                  b
                    ? refresh(b, editing ? undefined : saved?.id)
                    : run(1, editing ? undefined : saved?.id),
                )
              }
            >
              {editing ? 'Preview' : 'Refresh'}
            </button>
            {editing && (
              <button
                className="accent"
                disabled={busy}
                onClick={() =>
                  work(async () => {
                    const meta = { id: saved?.id, version: saved?.version }
                    await api(
                      boards ? '/boards' : '/reports',
                      boards
                        ? { ...meta, board: b }
                        : { ...meta, definition: p },
                    )
                    await reload()
                    reset()
                  })
                }
              >
                Save
              </button>
            )}
          </>
        ) : (
          c &&
          (boards ? c.admin : c.write) && (
            <button
              className="accent"
              onClick={() => {
                edit(true)
                if (boards) board(newBoard())
                else plan(newPlan())
              }}
            >
              <Plus size={16} />
              {boards ? 'New dashboard' : 'New report'}
            </button>
          )
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Loading…</p>}
      {c && (
        <fieldset disabled={busy}>
          {p || b ? (
            <>
              {editing && p && (
                <Editor
                  catalog={c}
                  p={p}
                  set={(v) => {
                    plan(v)
                    show(undefined)
                    stamp('')
                  }}
                />
              )}
              {editing && b && (
                <Designer
                  catalog={c}
                  b={b}
                  set={(v) => {
                    board(v)
                    render(undefined)
                    stamp('')
                  }}
                />
              )}
              {time && <small>Last refreshed {time}</small>}
              {results && b && <BoardView board={b} results={results} />}
              {result && p && (
                <article>
                  <div className="ra-line">
                    <h3>{p.title || p.name}</h3>
                    <span className="ra-pill">{result.count} records</span>
                    <strong>
                      {result.metric} · {result.total?.toLocaleString() ?? '—'}
                    </strong>
                  </div>
                  {p.chart !== 'None' && (
                    <Plot result={result} type={p.chart} legend={p.legend} />
                  )}
                  <Grid result={result} />
                  <div className="ra-line">
                    <button
                      disabled={page <= 1}
                      onClick={() =>
                        work(() =>
                          run(page - 1, editing ? undefined : saved?.id),
                        )
                      }
                    >
                      Previous
                    </button>
                    Page {page} of {Math.ceil(result.length / 25) || 1}
                    <button
                      disabled={page * 25 >= result.length}
                      onClick={() =>
                        work(() =>
                          run(page + 1, editing ? undefined : saved?.id),
                        )
                      }
                    >
                      Next
                    </button>
                  </div>
                </article>
              )}
            </>
          ) : (
            <>
              <div className="ra-line">
                <input
                  placeholder={'Search ' + title.toLowerCase()}
                  value={q}
                  onChange={(e) => search(e.target.value)}
                />
                {!boards && (
                  <>
                    <select
                      aria-label="Object filter"
                      value={target}
                      onChange={(e) => object(e.target.value)}
                    >
                      <option value="">All objects</option>
                      {c.sources.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Creator filter"
                      value={creator}
                      onChange={(e) => author(e.target.value)}
                    >
                      <option value="">All creators</option>
                      {[
                        ...new Map(
                          c.reports.map((r) => [r.creator.id, r.creator.name]),
                        ),
                      ].map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Format filter"
                      value={format}
                      onChange={(e) => kind(e.target.value)}
                    >
                      <option value="">All types</option>
                      {opts(formats)}
                    </select>
                    <label>
                      <input
                        type="checkbox"
                        checked={recent}
                        onChange={(e) => viewed(e.target.checked)}
                      />{' '}
                      Recently viewed
                    </label>
                  </>
                )}
              </div>
              {!items.length && (
                <article>No matching {title.toLowerCase()}.</article>
              )}
              {items.map((x) => {
                const r = 'definition' in x ? x : undefined,
                  d = 'widgets' in x ? x : undefined
                const manage =
                  c.admin ||
                  (r &&
                    c.write &&
                    r.creator.id === c.userId &&
                    r.definition.audience === 'Private')
                function configure(copy: boolean) {
                  select(copy ? undefined : x)
                  edit(true)
                  if (r)
                    plan(
                      copy
                        ? {
                            ...r.definition,
                            name: r.definition.name + ' copy',
                            audience: 'Private',
                          }
                        : r.definition,
                    )
                  if (d)
                    board(
                      copy
                        ? {
                            ...clean(d),
                            name: d.name + ' copy',
                            active: false,
                            default: false,
                          }
                        : clean(d),
                    )
                }
                return (
                  <article key={x.id} className="ra-line">
                    <div className="ra-grow">
                      <strong>{r?.definition.name ?? d?.name}</strong>
                      <small>
                        {r
                          ? [
                              r.definition.format,
                              c.sources.find(
                                (s) => s.id === r.definition.target,
                              )?.name,
                              r.definition.audience,
                            ].join(' · ')
                          : [
                              d?.kind,
                              d?.audience,
                              d?.active ? 'Active' : 'Draft',
                              d?.default ? 'Default' : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                      </small>
                      {r?.definition.description}
                      <small>
                        Created by {x.creator.name} ·{' '}
                        {new Date(x.createdAt).toLocaleDateString()} · Updated
                        by {x.modifier.name}{' '}
                        {new Date(x.updatedAt).toLocaleString()}
                      </small>
                    </div>
                    <button
                      className="accent"
                      onClick={() =>
                        work(async () => {
                          select(x)
                          if (r) {
                            plan(r.definition)
                            await run(1, x.id)
                          }
                          if (d) {
                            board(clean(d))
                            await refresh(d, x.id)
                          }
                        })
                      }
                    >
                      {boards ? 'Open' : 'Run'}
                    </button>
                    {manage && (
                      <button onClick={() => configure(false)}>Edit</button>
                    )}
                    {(boards ? c.admin : c.write) && (
                      <button onClick={() => configure(true)}>Clone</button>
                    )}
                    {c.admin && (
                      <button
                        onClick={() =>
                          work(async () => {
                            if (
                              confirm(
                                'Delete this ' +
                                  (boards ? 'dashboard' : 'report') +
                                  '?',
                              )
                            ) {
                              await api(
                                (boards ? '/boards/' : '/reports/') + x.id,
                                { version: x.version },
                                'DELETE',
                              )
                              await reload()
                            }
                          })
                        }
                      >
                        Delete
                      </button>
                    )}
                  </article>
                )
              })}
            </>
          )}
        </fieldset>
      )}
    </section>
  )
}
