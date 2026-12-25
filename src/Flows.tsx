import { lazy, Suspense, useState, useEffect } from 'react'
import { request } from './api'
import { Picker } from './Related'
const FlowEditor = lazy(() =>
  import('./FlowEditor').then((m) => ({ default: m.FlowEditor })),
)
import {
  types,
  emptyGraph,
  type FlowRow,
  type Graph,
  type Run,
  type SourceInfo,
  type Prompt,
} from './flowModel'
import './flows.css'
type Data = { rows: FlowRow[]; sources: SourceInfo[]; smtp: boolean }
const date = (v?: string | null) => (v ? new Date(v).toLocaleString() : '—')
const status = (f: FlowRow) =>
  f.active
    ? f.last?.state === 'FAILED'
      ? 'Error'
      : 'Active'
    : f.version === 1
      ? 'Draft'
      : 'Inactive'
export function Inbox({ compact = false, readOnly = false }) {
  const [items, set] = useState<
      {
        id: string
        message: string
        kind: string
        done: boolean
        createdAt: string
        execution: { recordId: string }
      }[]
    >([]),
    [error, show] = useState('')
  useEffect(() => {
    const refresh = () =>
      request<typeof items>('flows/items')
        .then(set)
        .catch((e) => show(e.message))
    refresh()
    const timer = setInterval(refresh, 15000)
    return () => clearInterval(timer)
  }, [])
  const list = items.filter((i) =>
    compact ? i.kind === 'NOTIFICATION' && !i.done : true,
  )
  return (
    <section className="flowbox">
      <h2>{compact ? 'Flow notifications' : 'Tasks'}</h2>
      {error || (!list.length && 'No items yet.')}
      {list.map((i) => (
        <article key={i.id}>
          <label>
            <input
              type="checkbox"
              checked={i.done}
              disabled={readOnly}
              onChange={() =>
                request('flows/items/' + i.id, { done: !i.done }, 'PATCH')
                  .then(() =>
                    set(
                      items.map((x) => (x === i ? { ...x, done: !x.done } : x)),
                    ),
                  )
                  .catch((e) => show(e.message))
              }
            />
            {i.message}
          </label>
          <small>
            {i.kind} · {date(i.createdAt)} · {i.execution.recordId}
          </small>
        </article>
      ))}
    </section>
  )
}
export function Flows({ admin }: { admin: boolean }) {
  const [data, set] = useState<Data>(),
    [edit, open] = useState<{ draft: Graph; row?: FlowRow }>(),
    [runner, run] = useState<FlowRow>(),
    [history, view] = useState<{ row: FlowRow; runs: Run[] }>(),
    [query, search] = useState(''),
    [type, filter] = useState(''),
    [state, byState] = useState(''),
    [error, show] = useState(''),
    [busy, wait] = useState(false)
  async function perform(fn: () => Promise<void>) {
    wait(true)
    show('')
    try {
      await fn()
    } catch (e) {
      show((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const reload = async () =>
    set(
      admin
        ? await request<Data>('flows')
        : {
            rows: await request<FlowRow[]>('flows/available'),
            sources: [],
            smtp: false,
          },
    )
  useEffect(() => {
    void perform(reload)
  }, [admin])
  const inspect = async (row: FlowRow) =>
    view({ row, runs: await request<Run[]>('flows/' + row.id + '/history') })
  async function change(row: FlowRow, op: string, name?: string) {
    if (
      op === 'delete' &&
      !confirm('Archive ' + row.name + '? History will be retained.')
    )
      return
    await request(
      'flows/' + row.id + (op === 'delete' ? '' : '/' + op),
      { version: row.version, name },
      op === 'delete' ? 'DELETE' : 'POST',
    )
    open(undefined)
    await reload()
  }
  const rows = data?.rows.filter(
    (f) =>
      f.name.toLowerCase().includes(query.toLowerCase()) &&
      (!type || f.type === type) &&
      (!state || status(f) === state),
  )
  return (
    <div className="flowbox">
      {error && <p role="alert">{error}</p>}
      {runner ? (
        <Runner
          row={runner}
          close={() => {
            run(undefined)
            void perform(reload)
          }}
        />
      ) : history ? (
        <>
          <div className="flowbar">
            <button
              onClick={() => {
                view(undefined)
                void perform(reload)
              }}
            >
              Back
            </button>
            <h2>{history.row.name} · Execution history</h2>
            <button onClick={() => perform(() => inspect(history.row))}>
              Refresh
            </button>
          </div>
          <small>{history.row.id} · Latest 100 runs</small>
          {!history.runs.length && <p>No executions yet.</p>}
          {history.runs.map((r) => (
            <article key={r.id}>
              <b>
                {r.state} · {r.event} · v{r.version}
              </b>{' '}
              · Record {r.recordId}
              <p>
                Queued {date(r.queuedAt)} · Started {date(r.startedAt)} · Ended{' '}
                {date(r.endedAt)} · Retries {r.retries}
              </p>
              {r.reason && <p role="alert">{r.reason}</p>}
              <details>
                <summary>{r.steps.length} steps</summary>
                {r.steps.map((x) => (
                  <p key={x}>{x}</p>
                ))}
              </details>
              {r.state === 'FAILED' &&
                r.retries < 2 &&
                history.row.active === r.version &&
                !history.row.draft.nodes.some((n) => n.kind === 'Email') && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      perform(async () => {
                        await request('flows/runs/' + r.id + '/retry', {})
                        await inspect(history.row)
                      })
                    }
                  >
                    Retry
                  </button>
                )}
            </article>
          ))}
        </>
      ) : edit && data ? (
        <Suspense fallback={<p>Loading editor...</p>}>
          <FlowEditor
            {...edit}
            sources={data.sources}
            smtp={data.smtp}
            busy={busy}
            close={() => {
              show('')
              open(undefined)
            }}
            save={(draft, copy, activate) =>
              perform(async () => {
                const row = copy ? undefined : edit.row
                const saved = await request<FlowRow>(
                  'flows' + (row ? '/' + row.id : ''),
                  { draft, version: row?.version },
                  row ? 'PUT' : 'POST',
                )
                open({ draft: saved.draft, row: saved })
                if (activate) await change(saved, 'activate')
                else {
                  await reload()
                  open(undefined)
                }
              })
            }
          />
        </Suspense>
      ) : (
        <>
          <div className="flowbar">
            <h2>{admin ? 'Flow Builder' : 'Run a flow'}</h2>
            <button onClick={() => perform(reload)}>Refresh</button>
            {admin && (
              <button
                className="primary"
                onClick={() => open({ draft: emptyGraph() })}
              >
                New flow
              </button>
            )}
          </div>
          <div className="flowbar">
            <input
              placeholder="Search flows"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Flow type filter"
              value={type}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All types</option>
              {types.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            {admin && (
              <select
                aria-label="Flow status filter"
                value={state}
                onChange={(e) => byState(e.target.value)}
              >
                <option value="">All statuses</option>
                {['Draft', 'Active', 'Inactive', 'Error'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            )}
          </div>
          {!rows
            ? 'Loading…'
            : !rows.length
              ? 'No matching flows.'
              : rows.map((f) => (
                  <article key={f.id}>
                    <div className="flowbar">
                      <strong>{f.name}</strong>
                      <span className="flowbadge">{status(f)}</span>
                      {f.type} ·{' '}
                      {data?.sources.find((s) => s.id === f.target)?.name ??
                        f.target}
                    </div>
                    {admin && (
                      <>
                        <small>
                          By {f.creator.name} · Modified {date(f.updatedAt)} ·
                          Last run {date(f.last?.queuedAt)} {f.last?.state}{' '}
                          {f.schedule && ' · Next ' + date(f.schedule.nextAt)}
                        </small>
                        {f.last?.reason && <p role="alert">{f.last.reason}</p>}
                      </>
                    )}
                    <div className="flowbar">
                      {f.active && ['SCREEN', 'MANUAL'].includes(f.type) && (
                        <button className="primary" onClick={() => run(f)}>
                          Run
                        </button>
                      )}
                      {admin && (
                        <>
                          {!f.active && (
                            <button
                              onClick={() => open({ draft: f.draft, row: f })}
                            >
                              Edit
                            </button>
                          )}
                          <button
                            onClick={() =>
                              perform(() =>
                                change(f, f.active ? 'deactivate' : 'activate'),
                              )
                            }
                          >
                            {f.active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            onClick={() => {
                              const name = prompt(
                                'Clone name',
                                f.name + ' copy',
                              )
                              if (name)
                                void perform(() => change(f, 'clone', name))
                            }}
                          >
                            Clone
                          </button>
                          <button onClick={() => perform(() => inspect(f))}>
                            History
                          </button>
                          {!f.active && (
                            <button
                              onClick={() => perform(() => change(f, 'delete'))}
                            >
                              Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                ))}
        </>
      )}
    </div>
  )
}
function Runner({ row, close }: { row: FlowRow; close: () => void }) {
  const [token] = useState(() => crypto.randomUUID()),
    [recordId, pick] = useState(''),
    [trail, set] = useState<Prompt[]>([]),
    [answers, answer] = useState<Record<string, string | boolean>>({}),
    [ready, confirm] = useState(false),
    [result, finish] = useState<Run>(),
    [error, show] = useState(''),
    [busy, wait] = useState(false)
  const n = ready ? undefined : trail.at(-1),
    v = n ? (answers[n.key] ?? (n.kind === 'Checkbox' ? false : '')) : ''
  async function advance() {
    wait(true)
    show('')
    const values = n ? { ...answers, [n.key]: v } : answers
    const body = { answers: values, recordId, token, version: row.active }
    try {
      if (ready) finish(await request<Run>('flows/' + row.id + '/run', body))
      else {
        const { prompt } = await request<{ prompt?: Prompt }>(
          'flows/' + row.id + '/step',
          body,
        )
        answer(values)
        if (prompt) set([...trail, prompt])
        else confirm(true)
      }
    } catch (e) {
      show((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="flowrunner">
      <h2>{row.name}</h2>
      {error && <p role="alert">{error}</p>}
      {result ? (
        <p>
          {result.state} {result.reason}
        </p>
      ) : (
        <>
          {!trail.length && !ready && (
            <Picker caption="Choose record" target={row.target} onPick={pick} />
          )}
          {n && (
            <label>
              {n.title}
              {n.required ? ' *' : ''}
              {n.kind === 'Dropdown' ? (
                <select
                  value={String(v)}
                  onChange={(e) =>
                    answer({ ...answers, [n.key]: e.target.value })
                  }
                >
                  <option value="">Select</option>
                  {n.choices.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              ) : (
                <input
                  type={n.kind.toLowerCase()}
                  value={String(v)}
                  checked={!!v}
                  onChange={(e) =>
                    answer({
                      ...answers,
                      [n.key]:
                        n.kind === 'Checkbox'
                          ? e.target.checked
                          : e.target.value,
                    })
                  }
                />
              )}
            </label>
          )}
          {ready && <p>Submit this flow for record {recordId}?</p>}
          {(trail.length > 0 || ready) && (
            <button
              disabled={busy}
              onClick={() => {
                show('')
                if (ready) confirm(false)
                else if (n) {
                  const a = { ...answers }
                  delete a[n.key]
                  answer(a)
                  set(trail.slice(0, -1))
                  if (trail.length === 1) pick('')
                }
              }}
            >
              Previous
            </button>
          )}
          <button
            className="primary"
            disabled={busy || !recordId}
            onClick={advance}
          >
            {ready ? 'Submit' : 'Next'}
          </button>
        </>
      )}
      <button onClick={close}>{result ? 'Done' : 'Cancel'}</button>
    </div>
  )
}
