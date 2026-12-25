import { useState } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  MarkerType,
  type ReactFlowInstance,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { request } from './api'
import {
  types,
  elements,
  step,
  terminal,
  inputs,
  allowedOps,
  type Step,
  type Graph,
  type FlowRow,
  type SourceInfo,
} from './flowModel'
function Block({ data }: NodeProps) {
  const n = data.step as Step
  return (
    <div className={'flowblock ' + n.kind.split(' ')[0]}>
      {n.kind !== 'Start' && <Handle type="target" position={Position.Top} />}
      <small>{n.kind}</small>
      <strong>{n.title}</strong>
      {!terminal(n.kind) && (
        <Handle
          type="source"
          id="next"
          position={Position.Bottom}
          style={{ left: n.kind === 'Decision' ? '25%' : '50%' }}
        />
      )}
      {n.kind === 'Decision' && (
        <>
          <small>Yes　　　 No</small>
          <Handle
            type="source"
            id="otherwise"
            position={Position.Bottom}
            style={{ left: '75%' }}
          />
        </>
      )}
    </div>
  )
}
const nodeTypes = { block: Block }
type Props = {
  draft: Graph
  row?: FlowRow
  sources: SourceInfo[]
  smtp: boolean
  busy: boolean
  close: () => void
  save: (g: Graph, copy: boolean, activate: boolean) => void
}
export function FlowEditor({
  draft,
  row,
  sources,
  smtp,
  busy,
  close,
  save,
}: Props) {
  const [g, set] = useState(draft),
    [past, back] = useState<Graph[]>([]),
    [future, forward] = useState<Graph[]>([]),
    [selected, select] = useState(g.nodes[0].id),
    [notice, show] = useState(''),
    [api, init] = useState<ReactFlowInstance>(),
    [drag, move] = useState<{ id: string; x: number; y: number }>()
  const start = g.nodes.find((x) => x.kind === 'Start')!,
    n = g.nodes.find((x) => x.id === selected) ?? start
  function change(v: Partial<Graph>) {
    show('')
    back([...past.slice(-59), g])
    forward([])
    set({ ...g, ...v })
  }
  function patch(v: Partial<Step>, id = n.id) {
    change({ nodes: g.nodes.map((x) => (x.id === id ? { ...x, ...v } : x)) })
  }
  function add(kind: Step['kind'], pos?: { x: number; y: number }) {
    const parent = terminal(n.kind)
      ? (g.nodes.find((x) => x.next === n.id) ?? start)
      : n
    const a = step(kind, pos?.x ?? parent.x, pos?.y ?? parent.y + 144)
    const nodes = g.nodes.map((x) => ({
      ...x,
      y: !pos && x.y > parent.y ? x.y + 144 : x.y,
    }))
    if (!terminal(kind)) {
      a.next = parent.next
      nodes.find((x) => x.id === parent.id)!.next = a.id
      if (kind === 'Decision') {
        const end = step('End', a.x + 220, a.y + 144)
        a.otherwise = end.id
        nodes.push(end)
      }
    }
    change({ nodes: [...nodes, a] })
    select(a.id)
  }
  const obj = (id: string) => sources.find((o) => o.id === id)
  const fields = obj(g.target)?.fields ?? [],
    source = n.kind === 'Update Record' ? g.target : n.source
  const vars = [
    { key: '$id', kind: 'Text' },
    { key: '$user', kind: 'Text' },
    { key: '$today', kind: 'Date' },
    { key: '$now', kind: 'DateTime' },
    ...fields.map((f) => ({ key: '$record.' + f.key, kind: f.kind })),
    ...g.nodes
      .filter((x) => x.key && x !== n)
      .map((x) => ({
        key: '$var.' + x.key,
        kind:
          x.kind === 'Get Record'
            ? (obj(x.source)?.fields.find((f) => f.key === x.field)?.kind ??
              'Text')
            : x.input,
      })),
  ]
  const objs = sources.map((o) => (
    <option key={o.id} value={o.id}>
      {o.name}
    </option>
  ))
  const options = obj(source)?.fields.map((f) => (
    <option key={f.key} value={f.key}>
      {f.label} ({f.kind})
    </option>
  ))
  const time = g.startAt ? new Date(g.startAt) : null
  return (
    <>
      <div className="flowbar">
        <button onClick={close}>Back</button>
        <input
          aria-label="Flow name"
          placeholder="Flow name"
          value={g.name}
          onChange={(e) => change({ name: e.target.value })}
        />
        <button
          disabled={!past.length}
          onClick={() => {
            set(past.at(-1)!)
            back(past.slice(0, -1))
            forward([g, ...future])
            show('')
          }}
        >
          Undo
        </button>
        <button
          disabled={!future.length}
          onClick={() => {
            set(future[0])
            back([...past, g])
            forward(future.slice(1))
            show('')
          }}
        >
          Redo
        </button>
        <button
          onClick={() =>
            request('flows/validate', g)
              .then(() => show('Flow is valid.'))
              .catch((e) => show(e.message))
          }
        >
          Validate
        </button>
        <button disabled={busy} onClick={() => save(g, false, false)}>
          Save
        </button>
        <button
          disabled={busy}
          onClick={() => {
            const name = prompt('Save as', g.name + ' copy')
            if (name) save({ ...g, name }, true, false)
          }}
        >
          Save As
        </button>
        <button
          className="primary"
          disabled={busy}
          onClick={() => save(g, false, true)}
        >
          Save & activate
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      <div className="flowgrid">
        <div className="flowpalette">
          <h3>Elements</h3>
          <small>Click to insert or drag to place</small>
          {elements.slice(1).map((k) => (
            <button
              key={k}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/flow', k)}
              onClick={() => add(k)}
            >
              {k}
            </button>
          ))}
          <small>Cycles, deletion and subflows disabled.</small>
        </div>
        <div
          className="flowcanvas"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const kind = elements.find(
              (k) => k === e.dataTransfer.getData('application/flow'),
            )
            if (api && kind && kind !== 'Start')
              add(
                kind,
                api.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
              )
          }}
        >
          <ReactFlow
            onInit={init}
            nodeTypes={nodeTypes}
            fitView
            maxZoom={1.6}
            minZoom={0.15}
            deleteKeyCode={null}
            nodes={g.nodes.map((x) => ({
              id: x.id,
              type: 'block',
              selected: x === n,
              position:
                drag?.id === x.id
                  ? { x: drag.x, y: drag.y }
                  : { x: x.x, y: x.y },
              data: { step: x },
            }))}
            edges={g.nodes.flatMap((x) =>
              (['next', 'otherwise'] as const)
                .filter((k) => x[k])
                .map((k) => ({
                  id: x.id + k,
                  source: x.id,
                  target: x[k],
                  sourceHandle: k,
                  label:
                    x.kind === 'Decision' ? (k === 'next' ? 'Yes' : 'No') : '',
                  markerEnd: { type: MarkerType.ArrowClosed },
                  style: { stroke: '#657664', strokeWidth: 2 },
                })),
            )}
            onNodeClick={(_, x) => select(x.id)}
            onNodeDrag={(_, x) => move({ id: x.id, ...x.position })}
            onNodeDragStop={(_, x) => {
              move(undefined)
              select(x.id)
              patch(x.position, x.id)
            }}
            onConnect={(e) =>
              patch(
                {
                  [e.sourceHandle === 'otherwise' ? 'otherwise' : 'next']:
                    e.target,
                },
                e.source,
              )
            }
          >
            <Background />
            <Controls />
          </ReactFlow>
        </div>
        <div className="flowconfig">
          <h3>
            {n.kind} · {row ? 'Edit' : 'New'}
          </h3>
          <label>
            Label
            <input
              value={n.title}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          {n.kind === 'Start' && (
            <>
              <label>
                Trigger
                <select
                  value={g.type}
                  onChange={(e) =>
                    change({ type: e.target.value as Graph['type'] })
                  }
                >
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                Object
                <select
                  value={g.target}
                  onChange={(e) => change({ target: e.target.value })}
                >
                  {objs}
                </select>
              </label>
              {g.type === 'RECORD' ? (
                <label>
                  After save
                  <select
                    value={g.event}
                    onChange={(e) =>
                      change({ event: e.target.value as Graph['event'] })
                    }
                  >
                    {['CREATE', 'UPDATE', 'BOTH'].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
              ) : g.type === 'SCHEDULED' ? (
                <>
                  <label>
                    Start · {Intl.DateTimeFormat().resolvedOptions().timeZone}
                    <input
                      type="datetime-local"
                      value={
                        time
                          ? new Date(+time - time.getTimezoneOffset() * 60000)
                              .toISOString()
                              .slice(0, 16)
                          : ''
                      }
                      onChange={(e) =>
                        change({
                          startAt: e.target.value
                            ? new Date(e.target.value).toISOString()
                            : '',
                        })
                      }
                    />
                  </label>
                  <label>
                    Interval minutes · 0 runs once
                    <input
                      type="number"
                      min={0}
                      value={g.minutes}
                      onChange={(e) => change({ minutes: +e.target.value })}
                    />
                  </label>
                  <small>
                    Runs for each matching record as publishing admin.
                  </small>
                </>
              ) : (
                <label>
                  <input
                    type="checkbox"
                    checked={g.editors}
                    onChange={(e) => change({ editors: e.target.checked })}
                  />
                  Allow Editors to run
                </label>
              )}
            </>
          )}
          <datalist id="flowrefs">
            {vars.map((v, i) => (
              <option key={i} value={v.key} />
            ))}
          </datalist>
          {['Start', 'Decision'].includes(n.kind) && (
            <>
              <h3>Conditions</h3>
              <select
                value={n.mode}
                onChange={(e) =>
                  patch({ mode: e.target.value as Step['mode'] })
                }
              >
                <option value="AND">AND within groups, OR between</option>
                <option value="OR">OR within groups, AND between</option>
              </select>
              {n.rules.map((r, i) => {
                const update = (v: Partial<typeof r>) =>
                  patch({
                    rules: n.rules.map((x) => (x === r ? { ...r, ...v } : x)),
                  })
                return (
                  <article key={i}>
                    <select
                      aria-label="Reference"
                      value={r.left}
                      onChange={(e) =>
                        update({ left: e.target.value, op: 'Equals' })
                      }
                    >
                      {vars.map((v, j) => (
                        <option key={j}>{v.key}</option>
                      ))}
                    </select>
                    <select
                      value={r.op}
                      onChange={(e) =>
                        update({ op: e.target.value as typeof r.op })
                      }
                    >
                      {allowedOps(
                        vars.find((v) => v.key === r.left)?.kind ?? 'Text',
                        g.type === 'RECORD' &&
                          g.event !== 'CREATE' &&
                          r.left.startsWith('$record.'),
                      ).map((op) => (
                        <option key={op}>{op}</option>
                      ))}
                    </select>
                    {!['Changed', 'Is Empty', 'Is Not Empty'].includes(
                      r.op,
                    ) && (
                      <input
                        list="flowrefs"
                        placeholder="Value or reference"
                        value={r.right}
                        onChange={(e) => update({ right: e.target.value })}
                      />
                    )}
                    <label>
                      Group
                      <input
                        type="number"
                        min={1}
                        max={8}
                        value={r.group}
                        onChange={(e) => update({ group: +e.target.value })}
                      />
                    </label>
                    <button
                      onClick={() =>
                        patch({ rules: n.rules.filter((x) => x !== r) })
                      }
                    >
                      Remove
                    </button>
                  </article>
                )
              })}
              <button
                onClick={() =>
                  patch({
                    rules: [
                      ...n.rules,
                      { left: '$id', op: 'Equals', right: '', group: 1 },
                    ],
                  })
                }
              >
                Add condition
              </button>
            </>
          )}
          {['Get Record', 'Create Record'].includes(n.kind) && (
            <label>
              Source object
              <select
                value={n.source}
                onChange={(e) =>
                  patch({ source: e.target.value, field: '', values: [] })
                }
              >
                <option value="">Choose</option>
                {objs}
              </select>
            </label>
          )}
          {n.kind === 'Get Record' && (
            <label>
              Return field
              <select
                value={n.field}
                onChange={(e) => patch({ field: e.target.value })}
              >
                <option value="">Choose</option>
                {options}
              </select>
            </label>
          )}
          {['Screen', 'Assignment', 'Get Record'].includes(n.kind) && (
            <label>
              Variable name
              <input
                value={n.key}
                onChange={(e) => patch({ key: e.target.value })}
              />
            </label>
          )}
          {['Screen', 'Assignment'].includes(n.kind) && (
            <label>
              Input type
              <select
                value={n.input}
                onChange={(e) =>
                  patch({ input: e.target.value as Step['input'] })
                }
              >
                {inputs
                  .filter((t) => t !== 'Dropdown' || n.kind === 'Screen')
                  .map((t) => (
                    <option key={t}>{t}</option>
                  ))}
              </select>
            </label>
          )}
          {n.kind === 'Screen' && (
            <>
              {n.input === 'Dropdown' && (
                <label>
                  Choices, comma separated
                  <input
                    value={n.choices.join(',')}
                    onChange={(e) =>
                      patch({ choices: e.target.value.split(',') })
                    }
                  />
                </label>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={n.required}
                  onChange={(e) => patch({ required: e.target.checked })}
                />
                Required
              </label>
            </>
          )}
          {[
            'Get Record',
            'Assignment',
            'Assign Owner',
            'Notification',
            'Email',
            'Create Task',
          ].includes(n.kind) && (
            <label>
              {n.kind === 'Get Record'
                ? 'Record ID'
                : n.kind === 'Assign Owner'
                  ? 'Owner ID'
                  : n.kind === 'Assignment'
                    ? 'Value'
                    : 'Message'}
              <input
                list="flowrefs"
                value={n.value}
                onChange={(e) => patch({ value: e.target.value })}
              />
            </label>
          )}
          {n.kind === 'Email' && (
            <p>
              {smtp
                ? 'Fixed SMTP recipient · admin manual only'
                : 'SMTP is not configured. Activation blocked.'}
            </p>
          )}
          {['Create Record', 'Update Record'].includes(n.kind) && (
            <>
              {n.values.map((v, i) => {
                const update = (a: Partial<typeof v>) =>
                  patch({
                    values: n.values.map((x) => (x === v ? { ...v, ...a } : x)),
                  })
                return (
                  <article key={i}>
                    <select
                      value={v.field}
                      onChange={(e) => update({ field: e.target.value })}
                    >
                      <option value="">Choose field</option>
                      {options}
                    </select>
                    <input
                      list="flowrefs"
                      placeholder="Value or reference"
                      value={v.value}
                      onChange={(e) => update({ value: e.target.value })}
                    />
                    <button
                      onClick={() =>
                        patch({ values: n.values.filter((x) => x !== v) })
                      }
                    >
                      Remove
                    </button>
                  </article>
                )
              })}
              <button
                onClick={() =>
                  patch({ values: [...n.values, { field: '', value: '' }] })
                }
              >
                Map field
              </button>
            </>
          )}
          {!terminal(n.kind) &&
            (['next', 'otherwise'] as const)
              .slice(0, n.kind === 'Decision' ? 2 : 1)
              .map((k) => (
                <label key={k}>
                  {k === 'next' ? 'Next' : 'Otherwise'}
                  <select
                    value={n[k]}
                    onChange={(e) => patch({ [k]: e.target.value })}
                  >
                    <option value="">Disconnected</option>
                    {g.nodes.map(
                      (x, i) =>
                        x !== n &&
                        x.kind !== 'Start' && (
                          <option key={x.id} value={x.id}>
                            {i + 1} · {x.title}
                          </option>
                        ),
                    )}
                  </select>
                </label>
              ))}
          {n.kind !== 'Start' && (
            <button
              onClick={() => {
                change({
                  nodes: g.nodes
                    .filter((x) => x !== n)
                    .map((x) => ({
                      ...x,
                      next: x.next === n.id ? n.next : x.next,
                      otherwise: x.otherwise === n.id ? n.next : x.otherwise,
                    })),
                })
                select(start.id)
              }}
            >
              Remove node
            </button>
          )}
          <small>
            Use a literal or a single reference such as $id, $user, $today,
            $now, $record.company or $var.result.
          </small>
        </div>
      </div>
    </>
  )
}
